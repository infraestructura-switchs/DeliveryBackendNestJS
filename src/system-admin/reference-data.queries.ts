export const REFERENCE = {
  issues: { table: 'order_issue_reasons', columns: ['code','title_en','title_es','is_enabled','sort_order'], order: 'sort_order ASC, id ASC', toggle: 'is_enabled', removable: false },
  currencies: { table: 'currencies', columns: ['currency_name','currency_code','currency_symbol','currency_position','no_of_decimal','thousand_separator','decimal_separator','exchange_rate','usd_price','is_cryptocurrency'], order: 'currency_code ASC, id ASC', toggle: '', removable: true },
  denominations: { table: 'denominations', columns: ['name','value','type','description','is_active','sort_order'], order: 'sort_order ASC, value ASC, id ASC', toggle: 'is_active', removable: true },
  documents: { table: 'identification_documents', columns: ['code','name','is_enabled'], order: 'code ASC, id ASC', toggle: 'is_enabled', removable: false },
} as const;
export type Kind = keyof typeof REFERENCE;
export const REFERENCE_READ_QUERIES = Object.values(REFERENCE).map(c =>
  `SELECT id, ${c.columns.join(', ')} FROM ${c.table} ORDER BY ${c.order}`);
