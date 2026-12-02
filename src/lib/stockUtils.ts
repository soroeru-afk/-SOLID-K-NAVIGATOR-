/**
 * 日本株・米国株（ティッカー）の判定、URL生成、入力正規化、一括抽出パース用ユーティリティ
 */

export function isUsStockCode(code?: string | null): boolean {
  if (!code) return false;
  const trimmed = code.trim().toUpperCase();
  // 日本株の証券コード（新英数字コード 130A 等を含む）は必ず数字始まり。
  // 米国株ティッカーは英字始まり（例: PLTR, NVDA, AAPL, BRK.B, BRK-B, T）。
  return /^[A-Z][A-Z0-9.-]{0,6}$/.test(trimmed);
}

export function getCurrencySymbol(code?: string | null): '$' | '¥' {
  return isUsStockCode(code) ? '$' : '¥';
}

export interface StockUrls {
  isUs: boolean;
  kabutanBase: string;
  kabutanChart: string;
  kabutanKessan: string;
  kabutanNews: string;
  yahooFinance: string;
  yahooBbs: string;
}

export function getStockUrls(code: string): StockUrls {
  const normalized = code.trim().toUpperCase();
  const isUs = isUsStockCode(normalized);
  const encoded = encodeURIComponent(normalized);

  if (isUs) {
    return {
      isUs: true,
      kabutanBase: `https://us.kabutan.jp/stocks/${encoded}`,
      kabutanChart: `https://us.kabutan.jp/stocks/${encoded}/chart`,
      kabutanKessan: `https://us.kabutan.jp/stocks/${encoded}/finance`,
      kabutanNews: `https://us.kabutan.jp/stocks/${encoded}/news`,
      yahooFinance: `https://finance.yahoo.co.jp/quote/${encoded}`,
      yahooBbs: `https://finance.yahoo.co.jp/quote/${encoded}/bbs`,
    };
  }

  return {
    isUs: false,
    kabutanBase: `https://kabutan.jp/stock/?code=${encoded}`,
    kabutanChart: `https://kabutan.jp/stock/chart?code=${encoded}`,
    kabutanKessan: `https://kabutan.jp/stock/finance?code=${encoded}`,
    kabutanNews: `https://kabutan.jp/stock/news?code=${encoded}`,
    yahooFinance: `https://finance.yahoo.co.jp/quote/${encoded}.T`,
    yahooBbs: `https://finance.yahoo.co.jp/quote/${encoded}.T/bbs`,
  };
}

/**
 * 株探（日本株・米国株）や Yahoo!ファイナンスのURLから銘柄コード／ティッカーを抽出
 */
export function extractCodeFromUrl(text: string): string | null {
  // 1. 株探 米国株: https://us.kabutan.jp/stocks/PLTR (後ろに /chart 等があっても対応)
  const usKabutanMatch = text.match(/us\.kabutan\.jp\/stocks\/([A-Za-z][A-Za-z0-9.-]{0,6})(?:[/?#]|$)/i);
  if (usKabutanMatch) {
    return usKabutanMatch[1].toUpperCase();
  }

  // 2. 株探 日本株: https://kabutan.jp/stock/?code=7203 など
  const jpKabutanMatch = text.match(/kabutan\.jp\/stock\/[^?\s]*\?[^#\s]*\bcode=([0-9][0-9A-Za-z]{3,4})/i);
  if (jpKabutanMatch) {
    return jpKabutanMatch[1].toUpperCase();
  }

  // 3. Yahoo!ファイナンス (JP / US): https://finance.yahoo.co.jp/quote/PLTR または /quote/7203.T
  const yahooMatch = text.match(/finance\.yahoo\.(?:co\.jp|com)\/quote\/([A-Za-z0-9.-]{1,10})(?:[/?#]|$)/i);
  if (yahooMatch) {
    let raw = yahooMatch[1].toUpperCase();
    // 日本株の .T サフィックスは除去
    if (/^[0-9][0-9A-Z]{3,4}\.T$/.test(raw)) {
      raw = raw.replace(/\.T$/, '');
    }
    return raw;
  }

  return null;
}

function toHalfWidthAlnum(str: string): string {
  return str.replace(/[Ａ-Ｚａ-ｚ０-９．－]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0xfee0)
  );
}

export function isValidStockCode(code: string): boolean {
  const normalized = toHalfWidthAlnum(code).trim().toUpperCase();
  return /^[0-9][0-9A-Z]{3,4}$/.test(normalized) || /^[A-Z][A-Z0-9.-]{0,6}$/.test(normalized);
}

/**
 * 単一入力の銘柄コード／ティッカーを正規化（URL貼り付けや小文字・全角ティッカーにも対応）
 */
export function normalizeStockCode(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  const fromUrl = extractCodeFromUrl(trimmed);
  if (fromUrl) return fromUrl;

  // 【PLTR】 や [7203] のような括弧囲み・全角英数字にも対応
  const stripped = toHalfWidthAlnum(trimmed)
    .replace(/^[【\[(\s]+|[】\])\s]+$/g, '')
    .toUpperCase();
  if (/^[0-9][0-9A-Z]{3,4}\.T$/.test(stripped)) {
    return stripped.replace(/\.T$/, '');
  }
  return stripped;
}

/**
 * 一括抽出の1行から { code, name } を抽出（日本株・米国株・URL貼り付け・株探タイトル形式に対応）
 */
export function parseBulkStockLine(rawLine: string): { code: string; name: string } | null {
  const line = rawLine.trim();
  if (!line) return null;

  // パターン1: 行に株探・Yahoo URLが含まれる場合
  const urlMatch = line.match(/https?:\/\/\S+/i);
  if (urlMatch) {
    const extracted = extractCodeFromUrl(urlMatch[0]);
    if (extracted) {
      const rest = line
        .replace(urlMatch[0], ' ')
        .replace(/^\s*[-:|,、\t]+\s*|\s*[-:|,、\t]+\s*$/g, '')
        .trim();
      return {
        code: extracted,
        name: rest || extracted,
      };
    }
  }

  // パターン2: 株探コピー形式「パランティア・テクノロジーズ【PLTR】」「トヨタ自動車【7203】」
  const bracketMatch = line.match(/^(.*?)\s*[【\[]([A-Za-zＡ-Ｚａ-ｚ][A-Za-zＡ-Ｚａ-ｚ0-9０-９.\-．－]{0,6}|[0-9０-９][0-9０-９A-Za-zＡ-Ｚａ-ｚ]{3,4})[】\]](.*)$/);
  if (bracketMatch) {
    const code = toHalfWidthAlnum(bracketMatch[2]).toUpperCase();
    const before = bracketMatch[1].trim();
    const after = bracketMatch[3].replace(/^[\s:：・\-|]+/, '').trim();
    const name = before || after || code;
    return { code, name };
  }

  // パターン3: 通常の区切り形式（スペース・タブ・カンマ）
  // 例: "7203 トヨタ自動車", "PLTR パランティア", "パランティア PLTR", "pltr,Palantir", "NVDA"
  const parts = line.split(/[\s,、\t]+/).filter(Boolean);
  if (parts.length === 0) return null;

  const firstNormalized = normalizeStockCode(parts[0]);
  if (!isValidStockCode(firstNormalized) && parts.length >= 2) {
    const lastNormalized = normalizeStockCode(parts[parts.length - 1]);
    if (isValidStockCode(lastNormalized)) {
      return {
        code: lastNormalized,
        name: parts.slice(0, -1).join(' ').trim() || lastNormalized,
      };
    }
  }

  const name = parts.slice(1).join(' ').trim() || firstNormalized;
  return {
    code: firstNormalized,
    name,
  };
}
