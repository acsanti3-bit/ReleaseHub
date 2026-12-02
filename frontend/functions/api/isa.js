async function garantirEstruturaIntelliStock(context) {
  /*
    Estas tabelas pertencem ao módulo IntelliStock/uISA.
    A criação é idempotente: em bancos que já possuem os dados,
    nada é apagado ou recriado.
  */
  await context.env.DB
    .prepare(
      `
        CREATE TABLE IF NOT EXISTS isa_applications (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          display_order INTEGER NOT NULL DEFAULT 0,
          active INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
      `
    )
    .run();

  await context.env.DB
    .prepare(
      `
        CREATE TABLE IF NOT EXISTS isa_environment_versions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          environment_id INTEGER NOT NULL,
          application_id INTEGER NOT NULL,
          version TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
          UNIQUE(environment_id, application_id)
        )
      `
    )
    .run();

  await context.env.DB
    .prepare(
      `
        CREATE INDEX IF NOT EXISTS idx_isa_environment_versions_environment
        ON isa_environment_versions(environment_id)
      `
    )
    .run();

  await context.env.DB
    .prepare(
      `
        CREATE INDEX IF NOT EXISTS idx_isa_environment_versions_application
        ON isa_environment_versions(application_id)
      `
    )
    .run();
}


export async function onRequestGet(context) {
  try {
    await garantirEstruturaIntelliStock(context);
    const url =
      new URL(context.request.url);

    const environmentId =
      Number(
        url.searchParams.get(
          "environmentId"
        )
      );

    if (!environmentId) {
      return Response.json(
        {
          erro:
            "O ambiente da release é obrigatório.",
        },
        {
          status: 400,
        }
      );
    }

    const ambiente =
      await context.env.DB
        .prepare(
          `
            SELECT id
            FROM release_environments
            WHERE id = ?
          `
        )
        .bind(environmentId)
        .first();

    if (!ambiente) {
      return Response.json(
        {
          erro:
            "Ambiente da release não encontrado.",
        },
        {
          status: 404,
        }
      );
    }

    const resultado =
      await context.env.DB
        .prepare(
          `
            SELECT
              a.id,
              a.name,
              a.display_order,
              a.active,
              COALESCE(
                (
                  SELECT v.version
                  FROM isa_environment_versions v
                  WHERE v.application_id = a.id
                    AND v.environment_id = ?
                  ORDER BY v.updated_at DESC
                  LIMIT 1
                ),
                ''
              ) AS version,
              (
                SELECT v.updated_at
                FROM isa_environment_versions v
                WHERE v.application_id = a.id
                  AND v.environment_id = ?
                ORDER BY v.updated_at DESC
                LIMIT 1
              ) AS updated_at
            FROM isa_applications a

            WHERE a.active = 1

            ORDER BY
              a.display_order ASC,
              a.name ASC
          `
        )
        .bind(
          environmentId,
          environmentId
        )
        .all();

    return Response.json({
      environmentId,
      applications:
        resultado.results ?? [],
    });
  } catch (error) {
    console.error(
      "Erro ao carregar versões IntelliStock:",
      error
    );

    return Response.json(
      {
        erro:
          "Não foi possível carregar as versões dos aplicativos uISA.",
      },
      {
        status: 500,
      }
    );
  }
}


export async function onRequestPut(context) {
  try {
    await garantirEstruturaIntelliStock(context);
    const usuario =
      context.data.usuario;

    if (
      !usuario ||
      usuario.role === "visualizador"
    ) {
      return Response.json(
        {
          erro:
            "Seu perfil possui acesso somente para visualização.",
        },
        {
          status: 403,
        }
      );
    }

    const body =
      await context.request.json();

    const environmentId =
      Number(body.environmentId);

    const applicationId =
      Number(body.applicationId);

    const version =
      String(
        body.version ?? ""
      ).trim();

    if (!environmentId) {
      return Response.json(
        {
          erro:
            "O ambiente da release é obrigatório.",
        },
        {
          status: 400,
        }
      );
    }

    if (!applicationId) {
      return Response.json(
        {
          erro:
            "O aplicativo uISA é obrigatório.",
        },
        {
          status: 400,
        }
      );
    }

    if (!version) {
      return Response.json(
        {
          erro:
            "Informe a versão do aplicativo.",
        },
        {
          status: 400,
        }
      );
    }

    const ambiente =
      await context.env.DB
        .prepare(
          `
            SELECT id
            FROM release_environments
            WHERE id = ?
          `
        )
        .bind(environmentId)
        .first();

    if (!ambiente) {
      return Response.json(
        {
          erro:
            "Ambiente da release não encontrado.",
        },
        {
          status: 404,
        }
      );
    }

    const aplicacao =
      await context.env.DB
        .prepare(
          `
            SELECT
              id,
              name,
              active
            FROM isa_applications
            WHERE id = ?
          `
        )
        .bind(applicationId)
        .first();

    if (!aplicacao) {
      return Response.json(
        {
          erro:
            "Aplicativo uISA não encontrado.",
        },
        {
          status: 404,
        }
      );
    }

    if (
      Number(aplicacao.active) !== 1
    ) {
      return Response.json(
        {
          erro:
            "Este aplicativo uISA está inativo.",
        },
        {
          status: 400,
        }
      );
    }

    const existente =
      await context.env.DB
        .prepare(
          `
            SELECT
              id,
              version
            FROM isa_environment_versions
            WHERE environment_id = ?
              AND application_id = ?
          `
        )
        .bind(
          environmentId,
          applicationId
        )
        .first();

    const versaoAnterior =
      existente?.version ?? "";

    if (existente) {
      await context.env.DB
        .prepare(
          `
            UPDATE isa_environment_versions
            SET
              version = ?,
              updated_at = CURRENT_TIMESTAMP
            WHERE environment_id = ?
              AND application_id = ?
          `
        )
        .bind(
          version,
          environmentId,
          applicationId
        )
        .run();
    } else {
      await context.env.DB
        .prepare(
          `
            INSERT INTO isa_environment_versions
            (
              environment_id,
              application_id,
              version,
              created_at,
              updated_at
            )
            VALUES
            (
              ?,
              ?,
              ?,
              CURRENT_TIMESTAMP,
              CURRENT_TIMESTAMP
            )
          `
        )
        .bind(
          environmentId,
          applicationId,
          version
        )
        .run();
    }

    /*
      Confirma a gravação diretamente no banco antes de responder
      sucesso para a interface.
    */
    const salvo =
      await context.env.DB
        .prepare(
          `
            SELECT version
            FROM isa_environment_versions
            WHERE environment_id = ?
              AND application_id = ?
            ORDER BY updated_at DESC
            LIMIT 1
          `
        )
        .bind(
          environmentId,
          applicationId
        )
        .first();

    if (
      String(salvo?.version ?? "").trim() !==
      version
    ) {
      throw new Error(
        "A versão não foi confirmada no banco de dados."
      );
    }

    return Response.json({
      sucesso: true,

      application: {
        id:
          applicationId,

        name:
          aplicacao.name,

        version,

        previousVersion:
          versaoAnterior,
      },
    });
  } catch (error) {
    console.error(
      "Erro ao salvar versão IntelliStock:",
      error
    );

    return Response.json(
      {
        erro:
          "Não foi possível salvar a versão do aplicativo uISA.",
      },
      {
        status: 500,
      }
    );
  }
}