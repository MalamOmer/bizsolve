/** Reading and writing simple spreadsheet files (CSV), for moving a product list in and out of Kirgasolve. */

/** Turns rows into CSV text. Cells with commas, quotes or new lines are quoted. */
export function toCsv(rows: (string | number)[][]): string {
  const cell = (v: string | number) => {
    const s = String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map((r) => r.map(cell).join(',')).join('\r\n');
}

/** Reads CSV text into rows of cells. Handles quoted cells, doubled quotes and Windows line ends. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const src = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',' || c === ';' && !src.includes(',')) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((x) => x.trim() !== '')) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim() !== '')) rows.push(row);
  return rows;
}

export const PRODUCT_COLUMNS = ['name', 'code', 'category', 'unit', 'cost_price', 'sell_price', 'wholesale_price', 'wholesale_min', 'pack_unit', 'pack_size', 'warn_at', 'in_stock'] as const;
export type ProductColumn = (typeof PRODUCT_COLUMNS)[number];

/** Header words people use in their own spreadsheets, mapped to Kirgasolve's columns. */
const ALIASES: Record<string, ProductColumn> = {
  name: 'name', item: 'name', product: 'name', 'item name': 'name', 'product name': 'name', description: 'name',
  code: 'code', barcode: 'code', sku: 'code', 'product code': 'code',
  category: 'category', group: 'category', type: 'category',
  unit: 'unit', uom: 'unit',
  cost_price: 'cost_price', cost: 'cost_price', 'cost price': 'cost_price', 'buying price': 'cost_price', 'buy price': 'cost_price',
  sell_price: 'sell_price', price: 'sell_price', 'selling price': 'sell_price', 'sell price': 'sell_price', 'retail price': 'sell_price',
  wholesale_price: 'wholesale_price', 'wholesale price': 'wholesale_price', wholesale: 'wholesale_price',
  wholesale_min: 'wholesale_min', 'wholesale min': 'wholesale_min', 'wholesale from': 'wholesale_min',
  pack_unit: 'pack_unit', 'pack unit': 'pack_unit', pack: 'pack_unit',
  pack_size: 'pack_size', 'pack size': 'pack_size', 'per pack': 'pack_size',
  warn_at: 'warn_at', 'warn at': 'warn_at', 'low stock': 'warn_at', 'reorder level': 'warn_at',
  in_stock: 'in_stock', 'in stock': 'in_stock', stock: 'in_stock', quantity: 'in_stock', qty: 'in_stock',
};

export interface ProductRow {
  line: number;
  name: string;
  values: Partial<Record<ProductColumn, string>>;
}

/** Reads a product list. The first row must name the columns; a name column is required. */
export function readProducts(text: string): { rows: ProductRow[]; error?: string } {
  const all = parseCsv(text);
  if (all.length < 2) return { rows: [], error: 'The file needs a header row and at least one product.' };
  const header = all[0]!.map((h) => ALIASES[h.trim().toLowerCase().replace(/[()₦]/g, '').trim()]);
  if (!header.includes('name')) return { rows: [], error: 'Add a column called "name" for the product names.' };
  const rows: ProductRow[] = [];
  all.slice(1).forEach((cells, i) => {
    const values: Partial<Record<ProductColumn, string>> = {};
    header.forEach((col, c) => { if (col && cells[c] !== undefined) values[col] = cells[c]!.trim(); });
    if (values.name) rows.push({ line: i + 2, name: values.name, values });
  });
  return { rows };
}
