export interface ClientVersion {
  id: number;
  importId: number;
  fantasyName: string;
  document: string;
  product: string;
  state: string;
  partner: string;
  version: string;
  activeLicenses: number;
}

export interface ClientVersionImport {
  id: number;
  fileName: string;
  totalRows: number;
  totalActiveLicenses: number;
  importedAt: string;
}

export interface ClientTaxRegime {
  document: string;
  regime: string;
  label: string;
  source: string;
  referenceYear: number | null;
  consultedAt: string;
}

export interface ClientTaxRegimeSyncError {
  document: string;
  erro: string;
}

export interface ClientTaxRegimeSyncResponse {
  processed: number;
  attempted: number;
  remaining: number;
  taxRegimes: Record<string, ClientTaxRegime>;
  errors: ClientTaxRegimeSyncError[];
  complete: boolean;
  retryAfter?: number | null;
}

export interface ClientVersionsResponse {
  clients: ClientVersion[];
  lastImport: ClientVersionImport | null;
  taxRegimes?: Record<string, ClientTaxRegime>;
  syncedRows?: number | null;
}

export interface ClientVersionImportRow {
  fantasyName: string;
  document: string;
  product: string;
  state: string;
  partner: string;
  version: string;
  activeLicenses: number;
}
