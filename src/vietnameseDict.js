const fs = require('node:fs');
const path = require('node:path');
const { WORD_CHAIN_STARTERS } = require('./gameData');

const SYLLABLE_RE = /^[\p{L}]+$/u;

// Curated everyday modern Vietnamese 2-syllable words/phrases to supplement the base dictionary
const MODERN_VIETNAMESE_WORDS = [
  'trà sữa',
  'trà đào',
  'trà chanh',
  'hồng trà',
  'lục trà',
  'bạc xỉu',
  'cà phê',
  'bánh mì',
  'bánh tráng',
  'bánh xèo',
  'bánh cuốn',
  'phở bò',
  'bún bò',
  'bún đậu',
  'cơm tấm',
  'gà rán',
  'bò né',
  'mì cay',
  'lẩu thái',
  'sinh tố',
  'nước mía',
  'sữa chua',
  'cà khịa',
  'bàn phím',
  'tai nghe',
  'điện thoại',
  'máy tính',
  'màn hình',
  'chuột máy',
  'đồng đội',
  'trận đấu',
  'kỷ niệm',
  'hồng hào',
  'bình minh',
  'hoa hồng',
  'hoa sen',
  'phê bình',
  'chốt kèo',
  'tụ họp',
];

function normSyllable(raw) {
  return String(raw || '').normalize('NFC').trim().toLowerCase();
}

function addWordPair(dictMap, firstRaw, secondRaw) {
  const first = normSyllable(firstRaw);
  const second = normSyllable(secondRaw);
  if (!first || !second || first === second) return false;
  if (!SYLLABLE_RE.test(first) || !SYLLABLE_RE.test(second)) return false;
  let set = dictMap.get(first);
  if (!set) {
    set = new Set();
    dictMap.set(first, set);
  }
  if (set.has(second)) return false;
  set.add(second);
  return true;
}

function loadVietnameseDictionary() {
  const dictMap = new Map();
  let totalWords = 0;

  const pkgDir = path.dirname(require.resolve('noitu/package.json'));
  const candidates = [
    path.join(pkgDir, 'assets', 'wordPairs.json'),
    path.join(pkgDir, 'dist', 'wordPairs.json'),
    path.join(pkgDir, 'wordPairs.json'),
    path.join(pkgDir, 'data', 'wordPairs.json'),
  ];
  const dictPath = candidates.find((p) => fs.existsSync(p));
  if (!dictPath) {
    throw new Error('Could not locate noitu wordPairs.json dictionary file.');
  }

  const rawJson = JSON.parse(fs.readFileSync(dictPath, 'utf8'));
  for (const [firstKey, seconds] of Object.entries(rawJson || {})) {
    if (!Array.isArray(seconds)) continue;
    for (const secondVal of seconds) {
      if (addWordPair(dictMap, firstKey, secondVal)) {
        totalWords += 1;
      }
    }
  }

  for (const phrase of [...WORD_CHAIN_STARTERS, ...MODERN_VIETNAMESE_WORDS]) {
    const parts = String(phrase || '').normalize('NFC').trim().replace(/\s+/g, ' ').split(' ');
    if (parts.length === 2 && addWordPair(dictMap, parts[0], parts[1])) {
      totalWords += 1;
    }
  }

  return { dictMap, totalWords };
}

const { dictMap, totalWords } = loadVietnameseDictionary();

function hasVietnameseWord(first, second) {
  const f = normSyllable(first);
  const s = normSyllable(second);
  if (!f || !s) return false;
  return Boolean(dictMap.get(f)?.has(s));
}

function countNextWords(syllable, usedWordsSet = null) {
  const first = normSyllable(syllable);
  const set = dictMap.get(first);
  if (!set || set.size === 0) return 0;
  if (!usedWordsSet || usedWordsSet.size === 0) return set.size;

  let count = 0;
  for (const second of set) {
    if (!usedWordsSet.has(`${first} ${second}`)) {
      count += 1;
    }
  }
  return count;
}

function pickValidStarter(preferredList = WORD_CHAIN_STARTERS, excludeWord = '') {
  const excluded = normSyllable(excludeWord).replace(/\s+/g, ' ');
  const goodPreferred = [];
  for (const raw of preferredList) {
    const norm = String(raw || '').normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
    const parts = norm.split(' ');
    if (parts.length !== 2 || norm === excluded) continue;
    if (!hasVietnameseWord(parts[0], parts[1])) continue;
    if (countNextWords(parts[1], new Set([norm])) >= 5) {
      goodPreferred.push(norm);
    }
  }
  if (goodPreferred.length > 0) {
    return goodPreferred[Math.floor(Math.random() * goodPreferred.length)];
  }

  // Fallback to any valid dictionary entry with >= 5 continuations
  const fallbackPool = [];
  for (const [first, seconds] of dictMap.entries()) {
    for (const second of seconds) {
      const candidate = `${first} ${second}`;
      if (candidate === excluded) continue;
      if (countNextWords(second, new Set([candidate])) >= 5) {
        fallbackPool.push(candidate);
        if (fallbackPool.length >= 200) break;
      }
    }
    if (fallbackPool.length >= 200) break;
  }
  if (fallbackPool.length > 0) {
    return fallbackPool[Math.floor(Math.random() * fallbackPool.length)];
  }
  return 'hoa hồng';
}

function getDictStats() {
  return { totalWords };
}

module.exports = {
  hasVietnameseWord,
  countNextWords,
  pickValidStarter,
  getDictStats,
};
