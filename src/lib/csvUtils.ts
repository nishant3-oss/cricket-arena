export const CSV_TEMPLATE_HEADERS = [
  'full_name',
  'display_name',
  'date_of_birth',
  'nationality',
  'country_of_origin',
  'primary_role',
  'secondary_role',
  'batting_hand',
  'bowling_arm',
  'bowling_style',
  'base_price_amount',
  'base_price_currency',
  'player_tier',
  'overseas_classification',
  'potential',
  'current_form',
  'batting_skill',
  'power_hitting',
  'batting_consistency',
  'timing',
  'against_pace',
  'against_spin',
  'finishing_ability',
  'bowling_skill',
  'pace_or_spin_quality',
  'bowling_accuracy',
  'variations',
  'economy_control',
  'wicket_taking_ability',
  'fielding_skill',
  'catching',
  'wicketkeeping_skill',
  'fitness',
  'stamina',
  'experience',
  'pressure_handling',
] as const;

export function parseCsvText(csvText: string): { headers: string[]; rows: string[][] } {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  const text = csvText.replace(/^\uFEFF/, ''); // strip UTF-8 BOM if present

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentField.trim());
      currentField = '';
    } else if (ch === '\r' && next === '\n') {
      currentRow.push(currentField.trim());
      if (currentRow.some((cell) => cell.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      currentRow.push(currentField.trim());
      if (currentRow.some((cell) => cell.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = '';
    } else {
      currentField += ch;
    }
  }

  currentRow.push(currentField.trim());
  if (currentRow.some((cell) => cell.length > 0)) {
    rows.push(currentRow);
  }

  if (rows.length === 0) {
    return { headers: [], rows: [] };
  }

  const [headers, ...dataRows] = rows;
  return { headers, rows: dataRows };
}

export function sanitizeCsvCell(value: string | number | boolean | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  // Prevent CSV spreadsheet formula injection
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

export function buildCsvDocument(headers: string[], rows: Array<Array<string | number | boolean | null | undefined>>): string {
  const lines = [headers.map((h) => sanitizeCsvCell(h)).join(',')];
  for (const row of rows) {
    lines.push(row.map((cell) => sanitizeCsvCell(cell)).join(','));
  }
  return lines.join('\r\n');
}

export function generateSamplePlayerCsv(): string {
  const sampleRows = [
    [
      'Vikramaditya Deshmukh',
      'V. Deshmukh',
      '1998-06-14',
      'India',
      'India',
      'Batter',
      'Middle-Order Enforcer',
      'Right-handed',
      'Right-arm',
      'Right-arm off-break',
      '500000',
      'USD',
      'Rare',
      'Domestic',
      '88',
      '82',
      '86',
      '81',
      '84',
      '87',
      '82',
      '85',
      '78',
      '28',
      '25',
      '30',
      '26',
      '30',
      '24',
      '79',
      '80',
      '15',
      '84',
      '81',
      '72',
      '80',
    ],
    [
      'Lachlan Vance',
      'L. Vance',
      '2001-11-02',
      'Australia',
      'Australia',
      'Fast Bowler',
      'Death-Over Specialist',
      'Left-handed',
      'Left-arm',
      'Left-arm fast',
      '400000',
      'USD',
      'Uncommon',
      'Overseas',
      '89',
      '78',
      '32',
      '36',
      '29',
      '30',
      '31',
      '26',
      '34',
      '84',
      '86',
      '79',
      '75',
      '78',
      '85',
      '74',
      '73',
      '12',
      '86',
      '84',
      '61',
      '76',
    ],
  ];
  return buildCsvDocument([...CSV_TEMPLATE_HEADERS], sampleRows);
}
