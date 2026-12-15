import type {
  ClientTaxRegime,
  ClientTaxRegimeSyncResponse,
  ClientVersionImportRow,
  ClientVersionsResponse,
} from "../types/clientVersions";


const API_BASE_URL =
  "https://releasehub.pages.dev";


async function lerResposta(
  response: Response
) {
  const contentType =
    response.headers.get(
      "content-type"
    ) || "";


  if (
    !contentType.includes(
      "application/json"
    )
  ) {
    throw new Error(
      "A API de versões dos clientes não respondeu corretamente."
    );
  }


  return response.json();
}


export async function listarVersoesClientes(
  atualizarIntelliWeb = false
): Promise<ClientVersionsResponse> {

  const url =
    new URL(
      `${API_BASE_URL}/api/client-versions`
    );


  if (
    atualizarIntelliWeb
  ) {
    url.searchParams.set(
      "refresh",
      "1"
    );
  }


  const response =
    await fetch(
      url.toString(),
      {
        method:
          "GET",

        credentials:
          "include",

        cache:
          "no-store",
      }
    );


  const data =
    await lerResposta(
      response
    );


  if (
    !response.ok
  ) {
    throw new Error(
      data.erro ||
      "Não foi possível carregar as versões dos clientes."
    );
  }


  return data as ClientVersionsResponse;
}


export async function importarVersoesClientes(
  fileName: string,
  rows: ClientVersionImportRow[]
): Promise<ClientVersionsResponse> {

  const response =
    await fetch(
      `${API_BASE_URL}/api/client-versions`,
      {
        method:
          "POST",

        credentials:
          "include",

        headers: {
          "Content-Type":
            "application/json",
        },

        body:
          JSON.stringify({
            fileName,
            rows,
          }),
      }
    );


  const data =
    await lerResposta(
      response
    );


  if (
    !response.ok
  ) {
    throw new Error(
      data.erro ||
      "Não foi possível importar o arquivo."
    );
  }


  return data as ClientVersionsResponse;
}


export async function consultarRegimeTributario(
  cnpj: string,
  atualizar = false
): Promise<ClientTaxRegime> {

  const url =
    new URL(
      `${API_BASE_URL}/api/company-tax-regime`
    );


  url.searchParams.set(
    "cnpj",
    cnpj
  );


  if (
    atualizar
  ) {
    url.searchParams.set(
      "refresh",
      "1"
    );
  }


  const response =
    await fetch(
      url.toString(),
      {
        method:
          "GET",

        credentials:
          "include",

        cache:
          "no-store",
      }
    );


  const data =
    await lerResposta(
      response
    );


  if (
    !response.ok
  ) {
    throw new Error(
      data.erro ||
      "Não foi possível consultar o regime tributário."
    );
  }


  return data as ClientTaxRegime;
}


export async function sincronizarRegimesTributarios(
  limit = 25
): Promise<ClientTaxRegimeSyncResponse> {

  const response =
    await fetch(
      `${API_BASE_URL}/api/company-tax-regime`,
      {
        method:
          "POST",

        credentials:
          "include",

        headers: {
          "Content-Type":
            "application/json",
        },

        body:
          JSON.stringify({
            limit,
          }),
      }
    );


  const data =
    await lerResposta(
      response
    );


  if (
    !response.ok
  ) {
    throw new Error(
      data.erro ||
      "Não foi possível atualizar os regimes tributários."
    );
  }


  return data as ClientTaxRegimeSyncResponse;
}
