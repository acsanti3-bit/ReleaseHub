function corsHeaders(context) {
  return {
    "Access-Control-Allow-Origin":
      context.env.FRONTEND_ORIGIN || "https://releasehub.iws.com.br",
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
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

function normalizarFormaTributacao(valor) {
  return String(valor ?? "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "_");
}

function rotuloFormaTributacao(forma) {
  switch (forma) {
    case "LUCRO_REAL":
      return "Lucro Real";
    case "LUCRO_PRESUMIDO":
      return "Lucro Presumido";
    case "LUCRO_ARBITRADO":
      return "Lucro Arbitrado";
    case "IMUNE":
      return "Imune";
    case "ISENTO":
      return "Isento";
    default:
      return "Regime normal";
  }
}

async function consultarCnpjApi(context, cnpj) {
  const key = String(context.env.CNPJAPI_KEY ?? "").trim();
  if (!key) return null;

  const response = await fetch(`https://api.cnpjapi.com.br/${cnpj}`, {
    method: "GET",
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${key}`,
    },
  });

  if (response.status === 429) {
    throw new Error(
      "A cota gratuita da CNPJAPI foi atingida por enquanto. O dado já consultado continua salvo no ReleaseHub."
    );
  }

  if (!response.ok) {
    throw new Error(`A CNPJAPI retornou o erro ${response.status}.`);
  }

  const data = await response.json();
  const crts = Array.isArray(data?.CrtCompativeis) ? data.CrtCompativeis : [];

  if (crts.includes(4)) {
    return {
      document: cnpj,
      regime: "mei",
      label: "MEI",
      source: "CNPJAPI",
      referenceYear: null,
    };
  }

  if (crts.includes(1) || crts.includes(2)) {
    return {
      document: cnpj,
      regime: "simples_nacional",
      label: "Simples Nacional",
      source: "CNPJAPI",
      referenceYear: null,
    };
  }

  const formas = Array.isArray(data?.RegimeTributario?.FormaTributacao)
    ? data.RegimeTributario.FormaTributacao
    : [];

  const forma = normalizarFormaTributacao(formas[0]);
  const ano = Number(data?.RegimeTributario?.AnoReferencia);

  return {
    document: cnpj,
    regime: forma ? forma.toLowerCase() : "regime_normal",
    label: rotuloFormaTributacao(forma),
    source: forma ? "ECF/CNPJAPI" : "CNPJAPI",
    referenceYear: Number.isFinite(ano) ? ano : null,
  };
}

async function consultarBrasilApi(cnpj) {
  const response = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${cnpj}`, {
    method: "GET",
    headers: { Accept: "application/json" },
  });

  if (response.status === 429) {
    throw new Error("A API pública de CNPJ limitou temporariamente as consultas.");
  }

  if (!response.ok) {
    throw new Error(`A API pública de CNPJ retornou o erro ${response.status}.`);
  }

  const data = await response.json();

  if (data?.opcao_pelo_mei === true) {
    return {
      document: cnpj,
      regime: "mei",
      label: "MEI",
      source: "BrasilAPI",
      referenceYear: null,
    };
  }

  if (data?.opcao_pelo_simples === true) {
    return {
      document: cnpj,
      regime: "simples_nacional",
      label: "Simples Nacional",
      source: "BrasilAPI",
      referenceYear: null,
    };
  }

  return {
    document: cnpj,
    regime: "regime_normal",
    label: "Regime normal",
    source: "BrasilAPI",
    referenceYear: null,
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

    const resultado =
      (await consultarCnpjApi(context, cnpj)) ||
      (await consultarBrasilApi(cnpj));

    const salvo = await salvarCache(context, resultado);
    return respostaJson(context, salvo);
  } catch (erro) {
    console.error("Erro ao consultar regime tributário:", erro);

    return respostaJson(
      context,
      {
        erro:
          erro instanceof Error
            ? erro.message
            : "Não foi possível consultar o regime tributário.",
      },
      500
    );
  }
}
