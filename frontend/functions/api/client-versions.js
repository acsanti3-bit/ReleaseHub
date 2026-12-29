function corsHeaders(context) {
  return {
    "Access-Control-Allow-Origin":
      context.env.FRONTEND_ORIGIN ||
      "https://releasehub.iws.com.br",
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

function sanitizarTexto(valor, tamanho = 300) {
  return String(valor ?? "").trim().slice(0, tamanho);
}

function sanitizarDocumento(valor) {
  return String(valor ?? "").replace(/\D/g, "").slice(0, 20);
}

function sanitizarVersao(valor) {
  const versao = sanitizarTexto(valor, 120);
  if (!versao || versao.toLowerCase().includes("undefined.undefined")) {
    return "";
  }
  return versao;
}

function sanitizarLicencas(valor) {
  const numero = Number(valor);
  if (!Number.isFinite(numero) || numero < 0) {
    return 0;
  }
  return Math.trunc(numero);
}

async function garantirColunaProduto(context) {
  const resultado = await context.env.DB
    .prepare("PRAGMA table_info(client_versions)")
    .all();

  const possuiProduto = (resultado.results ?? []).some(
    coluna => coluna.name === "product"
  );

  if (!possuiProduto) {
    await context.env.DB
      .prepare(
        "ALTER TABLE client_versions ADD COLUMN product TEXT NOT NULL DEFAULT ''"
      )
      .run();
  }
}

async function garantirTabelas(context) {
  await context.env.DB
    .prepare(`
      CREATE TABLE IF NOT EXISTS client_version_imports (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        file_name TEXT NOT NULL,
        total_rows INTEGER NOT NULL DEFAULT 0,
        total_active_licenses INTEGER NOT NULL DEFAULT 0,
        imported_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `)
    .run();

  await context.env.DB
    .prepare(`
      CREATE TABLE IF NOT EXISTS client_versions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        import_id INTEGER NOT NULL,
        fantasy_name TEXT NOT NULL,
        document TEXT NOT NULL DEFAULT '',
        product TEXT NOT NULL DEFAULT '',
        state TEXT NOT NULL DEFAULT '',
        partner TEXT NOT NULL DEFAULT '',
        version TEXT NOT NULL DEFAULT '',
        active_licenses INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (import_id) REFERENCES client_version_imports(id)
      )
    `)
    .run();

  await garantirColunaProduto(context);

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

  const indices = [
    "CREATE INDEX IF NOT EXISTS idx_client_versions_import ON client_versions (import_id)",
    "CREATE INDEX IF NOT EXISTS idx_client_versions_document ON client_versions (document)",
    "CREATE INDEX IF NOT EXISTS idx_client_versions_product ON client_versions (product)",
    "CREATE INDEX IF NOT EXISTS idx_client_versions_version ON client_versions (version)",
  ];

  for (const sql of indices) {
    await context.env.DB.prepare(sql).run();
  }
}

async function buscarUltimaImportacao(context) {
  return context.env.DB
    .prepare(`
      SELECT id, file_name, total_rows, total_active_licenses, imported_at
      FROM client_version_imports
      ORDER BY id DESC
      LIMIT 1
    `)
    .first();
}

async function buscarRegimesEmCache(context) {
  const resultado = await context.env.DB
    .prepare(`
      SELECT document, regime, label, source, reference_year, consulted_at
      FROM company_tax_regimes
    `)
    .all();

  const regimes = {};

  for (const item of resultado.results ?? []) {
    const documento = sanitizarDocumento(item.document);
    if (!documento) continue;

    regimes[documento] = {
      document: documento,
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

  return regimes;
}

async function montarResposta(context) {
  const ultimaImportacao = await buscarUltimaImportacao(context);
  const taxRegimes = await buscarRegimesEmCache(context);

  if (!ultimaImportacao) {
    return {
      clients: [],
      lastImport: null,
      taxRegimes,
    };
  }

  const resultadoClientes = await context.env.DB
    .prepare(`
      SELECT id, import_id, fantasy_name, document, product, state,
             partner, version, active_licenses
      FROM client_versions
      WHERE import_id = ?
      ORDER BY fantasy_name COLLATE NOCASE
    `)
    .bind(ultimaImportacao.id)
    .all();

  return {
    clients: (resultadoClientes.results ?? []).map(item => ({
      id: Number(item.id),
      importId: Number(item.import_id),
      fantasyName: item.fantasy_name ?? "",
      document: item.document ?? "",
      product: item.product ?? "",
      state: item.state ?? "",
      partner: item.partner ?? "",
      version: item.version ?? "",
      activeLicenses: Number(item.active_licenses ?? 0),
    })),
    lastImport: {
      id: Number(ultimaImportacao.id),
      fileName: ultimaImportacao.file_name,
      totalRows: Number(ultimaImportacao.total_rows ?? 0),
      totalActiveLicenses: Number(
        ultimaImportacao.total_active_licenses ?? 0
      ),
      importedAt: ultimaImportacao.imported_at,
    },
    taxRegimes,
  };
}

function obterConfiguracaoIntelliWeb(context) {
  const email = String(context.env.INTELLIWEB_EMAIL ?? "").trim();
  const password = String(context.env.INTELLIWEB_PASSWORD ?? "");
  const baseUrl = String(
    context.env.INTELLIWEB_URL ?? "https://intelliweb.iws.com.br"
  )
    .trim()
    .replace(/\/+$/, "");

  if (!email || !password) {
    throw new Error(
      "Configure INTELLIWEB_EMAIL e INTELLIWEB_PASSWORD nas variáveis seguras da Cloudflare."
    );
  }

  return { email, password, baseUrl };
}

function separarSetCookies(headers) {
  if (typeof headers.getSetCookie === "function") {
    return headers.getSetCookie();
  }

  const combinado = headers.get("set-cookie") || "";
  if (!combinado) return [];

  return combinado.split(/,(?=\s*[^;,\s]+=)/g);
}

function montarCookieHeader(headers) {
  return separarSetCookies(headers)
    .map(cookie => cookie.split(";")[0].trim())
    .filter(Boolean)
    .join("; ");
}

async function autenticarIntelliWeb(context) {
  const config = obterConfiguracaoIntelliWeb(context);

  const response = await fetch(`${config.baseUrl}/api/v1/auth/login`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      email: config.email,
      password: config.password,
    }),
    redirect: "manual",
  });

  if (response.status === 429) {
    throw new Error(
      "O IntelliWeb limitou temporariamente as tentativas de login. Tente novamente mais tarde."
    );
  }

  if (response.status === 401 || response.status === 403) {
    throw new Error(
      "O IntelliWeb recusou as credenciais configuradas no ReleaseHub."
    );
  }

  if (!response.ok) {
    throw new Error(`O login do IntelliWeb retornou o erro ${response.status}.`);
  }

  const cookie = montarCookieHeader(response.headers);
  if (!cookie) {
    throw new Error(
      "O IntelliWeb autenticou, mas não devolveu os cookies necessários para a consulta."
    );
  }

  return {
    ...config,
    cookie,
  };
}

async function buscarPaginaIntelliWeb(sessao, pagina, limite) {
  const url = new URL(`${sessao.baseUrl}/api/v1/admin/reports/versions`);
  url.searchParams.set("page", String(pagina));
  url.searchParams.set("limit", String(limite));

  const response = await fetch(url.toString(), {
    method: "GET",
    headers: {
      Accept: "application/json",
      Cookie: sessao.cookie,
    },
    redirect: "manual",
  });

  if (response.status === 401 || response.status === 403) {
    throw new Error(
      "A sessão do IntelliWeb não possui acesso ao relatório de versões."
    );
  }

  if (!response.ok) {
    throw new Error(
      `O relatório de versões do IntelliWeb retornou o erro ${response.status}.`
    );
  }

  const data = await response.json();
  if (!Array.isArray(data)) {
    throw new Error("O IntelliWeb retornou um formato inesperado de versões.");
  }

  return data;
}

async function buscarTodasVersoesIntelliWeb(context) {
  const sessao = await autenticarIntelliWeb(context);
  const limite = 500;
  const maxPaginas = 50;
  const registros = [];

  for (let pagina = 1; pagina <= maxPaginas; pagina += 1) {
    const itens = await buscarPaginaIntelliWeb(sessao, pagina, limite);
    registros.push(...itens);

    if (itens.length < limite) {
      break;
    }

    if (pagina === maxPaginas) {
      throw new Error(
        "A consulta atingiu o limite de segurança de páginas do IntelliWeb."
      );
    }
  }

  return registros;
}

function mapearLinhaIntelliWeb(item) {
  return {
    fantasyName: sanitizarTexto(item?.trading_name, 300),
    document: sanitizarDocumento(item?.document),
    product: sanitizarTexto(item?.name, 250),
    state: sanitizarTexto(item?.uf, 10),
    partner: sanitizarTexto(item?.partner, 250),
    version: sanitizarVersao(item?.full_version),
    activeLicenses: sanitizarLicencas(item?.total),
  };
}

async function salvarSnapshot(context, fileName, linhas) {
  if (!Array.isArray(linhas) || linhas.length === 0) {
    throw new Error("Nenhum cliente válido foi encontrado para salvar.");
  }

  const totalActiveLicenses = linhas.reduce(
    (total, item) => total + item.activeLicenses,
    0
  );

  const resultadoImportacao = await context.env.DB
    .prepare(`
      INSERT INTO client_version_imports (
        file_name, total_rows, total_active_licenses
      ) VALUES (?, ?, ?)
    `)
    .bind(fileName, linhas.length, totalActiveLicenses)
    .run();

  const importId = Number(resultadoImportacao.meta?.last_row_id);
  if (!importId) {
    throw new Error("Não foi possível identificar a consulta criada.");
  }

  const tamanhoLote = 50;
  for (let inicio = 0; inicio < linhas.length; inicio += tamanhoLote) {
    const lote = linhas.slice(inicio, inicio + tamanhoLote);
    const statements = lote.map(item =>
      context.env.DB
        .prepare(`
          INSERT INTO client_versions (
            import_id, fantasy_name, document, product, state,
            partner, version, active_licenses
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .bind(
          importId,
          item.fantasyName,
          item.document,
          item.product,
          item.state,
          item.partner,
          item.version,
          item.activeLicenses
        )
    );

    await context.env.DB.batch(statements);
  }

  return importId;
}

async function sincronizarIntelliWeb(context) {
  const dados = await buscarTodasVersoesIntelliWeb(context);
  const linhas = dados
    .map(mapearLinhaIntelliWeb)
    .filter(item => item.fantasyName && item.product);

  if (linhas.length === 0) {
    throw new Error("O IntelliWeb não retornou clientes válidos.");
  }

  await salvarSnapshot(context, "IntelliWeb - consulta automática", linhas);
  return linhas.length;
}

export async function onRequestOptions(context) {
  return new Response(null, {
    status: 204,
    headers: corsHeaders(context),
  });
}

export async function onRequestGet(context) {
  try {
    await garantirTabelas(context);

    const url = new URL(context.request.url);
    const atualizar = url.searchParams.get("refresh") === "1";

    let syncedRows = null;
    if (atualizar) {
      syncedRows = await sincronizarIntelliWeb(context);
    }

    const resultado = await montarResposta(context);

    return respostaJson(context, {
      ...resultado,
      syncedRows,
    });
  } catch (erro) {
    console.error("Erro ao consultar versões dos clientes:", erro);

    return respostaJson(
      context,
      {
        erro:
          erro instanceof Error
            ? erro.message
            : "Não foi possível consultar as versões dos clientes.",
      },
      500
    );
  }
}

export async function onRequestPost(context) {
  try {
    await garantirTabelas(context);

    const body = await context.request.json();
    const fileName = sanitizarTexto(body?.fileName, 300) || "importacao.xlsx";

    if (!Array.isArray(body?.rows)) {
      return respostaJson(
        context,
        { erro: "Nenhuma linha foi enviada para importação." },
        400
      );
    }

    const linhas = body.rows
      .map(item => ({
        fantasyName: sanitizarTexto(item?.fantasyName, 300),
        document: sanitizarDocumento(item?.document),
        product: sanitizarTexto(item?.product, 250),
        state: sanitizarTexto(item?.state, 10),
        partner: sanitizarTexto(item?.partner, 250),
        version: sanitizarVersao(item?.version),
        activeLicenses: sanitizarLicencas(item?.activeLicenses),
      }))
      .filter(item => item.fantasyName);

    if (linhas.length === 0) {
      return respostaJson(
        context,
        { erro: "O arquivo não possui clientes válidos para importação." },
        400
      );
    }

    await salvarSnapshot(context, fileName, linhas);
    const resultado = await montarResposta(context);

    return respostaJson(context, resultado, 201);
  } catch (erro) {
    console.error("Erro ao importar versões dos clientes:", erro);

    return respostaJson(
      context,
      {
        erro:
          erro instanceof Error
            ? erro.message
            : "Não foi possível importar as versões dos clientes.",
      },
      500
    );
  }
}
