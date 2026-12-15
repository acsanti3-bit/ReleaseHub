function corsHeaders(context) {
  return {
    "Access-Control-Allow-Origin":
      context.env.FRONTEND_ORIGIN || "https://releasehub.iws.com.br",
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Content-Type": "application/json; charset=UTF-8",
  };
}

function respostaJson(context, data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: corsHeaders(context),
  });
}

function limparCnpj(valor) {
  return String(valor ?? "").replace(/\D/g, "");
}

async function garantirTabela(context) {
  await context.env.DB
    .prepare(`
      CREATE TABLE IF NOT EXISTS company_tax_regimes (
        document TEXT PRIMARY KEY,
        regime TEXT NOT NULL DEFAULT '',
        label TEXT NOT NULL DEFAULT '',
        source TEXT NOT NULL DEFAULT '',
        reference_year INTEGER,
        consulted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `)
    .run();
}

function cacheValido(consultedAt) {
  if (!consultedAt) return false;

  const data = new Date(String(consultedAt).replace(" ", "T") + "Z");
  if (Number.isNaN(data.getTime())) return false;

  const idade = Date.now() - data.getTime();
  return idade < 30 * 24 * 60 * 60 * 1000;
}

function mapearCache(item) {
  return {
    document: item.document,
    regime: item.regime ?? "",
    label: item.label ?? "",
    source: item.source ?? "",
    referenceYear:
      item.reference_year === null || item.reference_year === undefined
        ? null
        : Number(item.reference_year),
    consultedAt: item.consulted_at ?? "",
  };
}

async function buscarCache(context, cnpj) {
  const item = await context.env.DB
    .prepare(`
      SELECT document, regime, label, source, reference_year, consulted_at
      FROM company_tax_regimes
      WHERE document = ?
      LIMIT 1
    `)
    .bind(cnpj)
    .first();

  return item ? mapearCache(item) : null;
}

async function salvarCache(context, resultado) {
  await context.env.DB
    .prepare(`
      INSERT INTO company_tax_regimes (
        document, regime, label, source, reference_year, consulted_at
      ) VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(document) DO UPDATE SET
        regime = excluded.regime,
        label = excluded.label,
        source = excluded.source,
        reference_year = excluded.reference_year,
        consulted_at = CURRENT_TIMESTAMP
    `)
    .bind(
      resultado.document,
      resultado.regime,
      resultado.label,
      resultado.source,
      resultado.referenceYear
    )
    .run();

  return buscarCache(context, resultado.document);
}

function textoNormalizado(valor) {
  return String(valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ");
}

function primeiroValor(data, nomes) {
  for (const nome of nomes) {
    if (data && data[nome] !== undefined && data[nome] !== null) {
      return data[nome];
    }
  }

  return undefined;
}

function interpretarRespostaBinobo(data, cnpj) {
  const raiz =
    data?.dados && typeof data.dados === "object"
      ? data.dados
      : data?.data && typeof data.data === "object"
        ? data.data
        : data;

  const mei = primeiroValor(raiz, [
    "mei",
    "isMei",
    "is_mei",
    "optanteMei",
    "optante_mei",
    "opcaoPeloMei",
    "opcao_pelo_mei",
  ]);

  const simples = primeiroValor(raiz, [
    "simples",
    "simplesNacional",
    "simples_nacional",
    "isSimples",
    "is_simples",
    "optanteSimples",
    "optante_simples",
    "opcaoPeloSimples",
    "opcao_pelo_simples",
  ]);

  if (mei === true || textoNormalizado(mei) === "sim") {
    return {
      document: cnpj,
      regime: "mei",
      label: "MEI",
      source: "Binobo",
      referenceYear: null,
    };
  }

  if (simples === true || textoNormalizado(simples) === "sim") {
    return {
      document: cnpj,
      regime: "simples_nacional",
      label: "Simples Nacional",
      source: "Binobo",
      referenceYear: null,
    };
  }

  const regimeBruto = primeiroValor(raiz, [
    "regime",
    "regimeTributario",
    "regime_tributario",
    "tipoRegime",
    "tipo_regime",
    "classificacao",
    "tipo",
    "label",
    "nome",
    "descricao",
  ]);

  const regime = textoNormalizado(regimeBruto);

  if (regime.includes("mei")) {
    return {
      document: cnpj,
      regime: "mei",
      label: "MEI",
      source: "Binobo",
      referenceYear: null,
    };
  }

  if (regime.includes("simples")) {
    return {
      document: cnpj,
      regime: "simples_nacional",
      label: "Simples Nacional",
      source: "Binobo",
      referenceYear: null,
    };
  }

  if (
    regime.includes("regular") ||
    regime.includes("presumido") ||
    regime.includes("real") ||
    regime.includes("normal")
  ) {
    return {
      document: cnpj,
      regime: "regime_normal",
      label: "Regime normal",
      source: "Binobo",
      referenceYear: null,
    };
  }

  throw new Error(
    "O Binobo respondeu, mas não foi possível identificar o regime tributário."
  );
}

async function consultarBinobo(cnpj) {
  const response = await fetch(
    `https://www.binobo.com.br/tabelas/api/v1/regime/${cnpj}`,
    {
      method: "GET",
      headers: {
        Accept: "application/json",
        "User-Agent": "IWS-ReleaseHub/1.0 (consulta-regime-tributario)",
      },
    }
  );

  if (response.status === 429) {
    const retryAfter = Number(response.headers.get("Retry-After"));
    const segundos =
      Number.isFinite(retryAfter) && retryAfter > 0
        ? Math.ceil(retryAfter)
        : 65;

    const erro = new Error(
      `O Binobo atingiu o limite temporário de consultas. Tente novamente em ${segundos} segundos.`
    );

    erro.retryAfter = segundos;
    throw erro;
  }

  if (response.status === 404) {
    return {
      document: cnpj,
      regime: "nao_encontrado",
      label: "Não encontrado",
      source: "Binobo",
      referenceYear: null,
    };
  }

  if (!response.ok) {
    throw new Error(`O Binobo retornou o erro ${response.status}.`);
  }

  const data = await response.json();
  return interpretarRespostaBinobo(data, cnpj);
}

async function buscarCnpjsPendentes(context, limite) {
  const ultimaImportacao = await context.env.DB
    .prepare(`
      SELECT id
      FROM client_version_imports
      ORDER BY id DESC
      LIMIT 1
    `)
    .first();

  if (!ultimaImportacao?.id) {
    return [];
  }

  const resultado = await context.env.DB
    .prepare(`
      SELECT DISTINCT cv.document
      FROM client_versions cv
      LEFT JOIN company_tax_regimes ctr
        ON ctr.document = cv.document
      WHERE cv.import_id = ?
        AND LENGTH(cv.document) = 14
        AND (
          ctr.document IS NULL
          OR datetime(ctr.consulted_at) < datetime('now', '-30 days')
        )
      ORDER BY cv.document
      LIMIT ?
    `)
    .bind(Number(ultimaImportacao.id), limite)
    .all();

  return (resultado.results ?? [])
    .map(item => limparCnpj(item.document))
    .filter(cnpj => cnpj.length === 14);
}

async function contarPendentes(context) {
  const ultimaImportacao = await context.env.DB
    .prepare(`
      SELECT id
      FROM client_version_imports
      ORDER BY id DESC
      LIMIT 1
    `)
    .first();

  if (!ultimaImportacao?.id) return 0;

  const resultado = await context.env.DB
    .prepare(`
      SELECT COUNT(DISTINCT cv.document) AS total
      FROM client_versions cv
      LEFT JOIN company_tax_regimes ctr
        ON ctr.document = cv.document
      WHERE cv.import_id = ?
        AND LENGTH(cv.document) = 14
        AND (
          ctr.document IS NULL
          OR datetime(ctr.consulted_at) < datetime('now', '-30 days')
        )
    `)
    .bind(Number(ultimaImportacao.id))
    .first();

  return Number(resultado?.total ?? 0);
}

async function sincronizarLote(context, limite) {
  const cnpjs = await buscarCnpjsPendentes(context, limite);
  const atualizados = {};
  const erros = [];
  let retryAfter = null;

  for (const cnpj of cnpjs) {
    try {
      const resultado = await consultarBinobo(cnpj);
      const salvo = await salvarCache(context, resultado);
      atualizados[cnpj] = salvo;
    } catch (erro) {
      const segundos = Number(erro?.retryAfter);

      if (Number.isFinite(segundos) && segundos > 0) {
        retryAfter = Math.ceil(segundos);
      }

      erros.push({
        document: cnpj,
        erro:
          erro instanceof Error
            ? erro.message
            : "Falha ao consultar CNPJ.",
      });

      if (retryAfter !== null) {
        break;
      }
    }
  }

  const remaining = await contarPendentes(context);

  return {
    processed: Object.keys(atualizados).length,
    attempted: cnpjs.length,
    remaining,
    taxRegimes: atualizados,
    errors: erros,
    complete: remaining === 0,
    retryAfter,
  };
}

export async function onRequestOptions(context) {
  return new Response(null, {
    status: 204,
    headers: corsHeaders(context),
  });
}

export async function onRequestGet(context) {
  try {
    await garantirTabela(context);

    const url = new URL(context.request.url);
    const cnpj = limparCnpj(url.searchParams.get("cnpj"));
    const forcar = url.searchParams.get("refresh") === "1";

    if (cnpj.length !== 14) {
      return respostaJson(context, { erro: "Informe um CNPJ válido." }, 400);
    }

    const cache = await buscarCache(context, cnpj);
    if (cache && cacheValido(cache.consultedAt) && !forcar) {
      return respostaJson(context, cache);
    }

    const resultado = await consultarBinobo(cnpj);
    const salvo = await salvarCache(context, resultado);
    return respostaJson(context, salvo);
  } catch (erro) {
    console.error("Erro ao consultar regime tributário:", erro);

    const retryAfter = Number(erro?.retryAfter);

    return respostaJson(
      context,
      {
        erro:
          erro instanceof Error
            ? erro.message
            : "Não foi possível consultar o regime tributário.",
        retryAfter:
          Number.isFinite(retryAfter) && retryAfter > 0
            ? Math.ceil(retryAfter)
            : null,
      },
      Number.isFinite(retryAfter) && retryAfter > 0 ? 429 : 500
    );
  }
}

export async function onRequestPost(context) {
  try {
    await garantirTabela(context);

    const body = await context.request.json().catch(() => ({}));
    const limiteSolicitado = Number(body?.limit ?? 8);

    // O endpoint /regime do Binobo tem limite específico de 10/min por IP.
    // Usamos no máximo 8 por rodada para manter margem de segurança.
    const limite = Math.min(
      8,
      Math.max(
        1,
        Number.isFinite(limiteSolicitado) ? Math.trunc(limiteSolicitado) : 8
      )
    );

    const resultado = await sincronizarLote(context, limite);
    return respostaJson(context, resultado);
  } catch (erro) {
    console.error("Erro ao sincronizar regimes tributários:", erro);

    return respostaJson(
      context,
      {
        erro:
          erro instanceof Error
            ? erro.message
            : "Não foi possível sincronizar os regimes tributários.",
      },
      500
    );
  }
}
