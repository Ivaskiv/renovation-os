/* I18N-01: finds Ukrainian text that would stay Ukrainian when Czech is chosen.
   Text counts as covered when it sits in a language branch (`ua ? … : …`, `{ ua: …, cz: … }`, `[ua, cz]`),
   or goes through the Czech dictionary (`t('…')`) and the dictionary knows it. */
import { parseAst } from 'rolldown/parseAst'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { translateCs } from '../../src/domain/i18n/translate.ts'

const cyr = /[\u0400-\u04FF]/
const LANG_COND = /\b(ua|cz|cs|uk|lang|language|isUa|isCz|isCs|locale)\b|'ua'|'cz'|"ua"|"cz"/
const LANG_KEY = /^(ua|uk)$/
const T_CALL = /^(t|tr|translateCs)$/
/* Shown on purpose in Ukrainian: the bilingual language switch, and the invite text that goes to Ukrainian-speaking workers. */
export const ALLOW = [/^Jazyk \/ Мова$/, /^Привіт! Тут твій графік робіт/, /^\{n\}, завтра \(/]
/* botPreview.ts holds the bot's own Ukrainian messages (shown as the bot sends them; tests/roles02 keeps them equal to the bot). */
export const SKIP = [/fixtures\//, /domain\/botPreview\.ts$/, /\/i18n\/(translate|dna)\.ts$/, /demoWorkspace\.ts$/, /pilot3kk\.ts$/, /\.test\./, /\.d\.ts$/]

function files(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) files(p, out)
    else if (/\.(ts|tsx)$/.test(name) && !SKIP.some(r => r.test(p))) out.push(p)
  }
  return out
}
const FN = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression', 'Program'])
function gated(stack, src) {
  for (let i = stack.length - 1; i > 0; i--) {
    const p = stack[i - 1], child = stack[i]
    const text = n => src.slice(n.start, n.end)
    if (p.type === 'ConditionalExpression' && child !== p.test && LANG_COND.test(text(p.test))) return 'branch'
    if (p.type === 'LogicalExpression' && p.operator === '&&' && child === p.right && LANG_COND.test(text(p.left))) return 'branch'
    if (p.type === 'IfStatement' && child !== p.test && LANG_COND.test(text(p.test))) return 'branch'
    if (p.type === 'SwitchCase' && p.test && LANG_COND.test(text(p.test))) return 'branch'
    if (p.type === 'Property' && child === p.value && LANG_KEY.test(String(p.key.name ?? p.key.value))) return 'key'
    if (p.type === 'ArrayExpression' && p.elements.length === 2 && p.elements[0] === child && p.elements[1] && !cyr.test(text(p.elements[1]))) return 'pair'
    if ((p.type === 'CallExpression' || p.type === 'NewExpression') && p.arguments.length >= 2 && p.arguments[0] === child && !cyr.test(text(p.arguments[1])) && /['"`]/.test(text(p.arguments[1])[0])) return 'pair'
    if (p.type === 'CallExpression' && T_CALL.test(p.callee.type === 'MemberExpression' ? p.callee.property.name : p.callee.name)) return 'dict'
    if (p.type === 'ImportDeclaration' || p.type === 'TSLiteralType' || p.type === 'TSTypeAnnotation') return 'import'
    if (FN.has(p.type) && p.type !== 'Program') { /* keep walking: a lang check outside the function still covers it */ }
  }
  return null
}
export function audit(root = 'src') {
  const found = []
  for (const file of files(root)) {
    const src = readFileSync(file, 'utf8')
    let ast
    try { ast = parseAst(src, { lang: file.endsWith('x') ? 'tsx' : 'ts' }) } catch (e) { found.push({ file, line: 0, text: 'PARSE ' + e.message, why: 'parse' }); continue }
    const lineOf = pos => src.slice(0, pos).split('\n').length
    const stack = []
    const visit = node => {
      if (!node || typeof node.type !== 'string') return
      stack.push(node)
      let text = null
      if (node.type === 'Literal' && typeof node.value === 'string') text = node.value
      else if (node.type === 'JSXText') text = node.value.trim()
      else if (node.type === 'TemplateLiteral') text = node.quasis.map(q => q.value.cooked ?? q.value.raw).join('{n}')
      if (text && cyr.test(text)) {
        const how = gated(stack, src)
        // Not in a language branch: the screen-wide Czech translator (CzScreen) handles it if the dictionary knows it.
        if ((how === 'dict' || !how) && !ALLOW.some(r => r.test(text)) && translateCs(text.replace(/\s+/g, ' ')).missing) found.push({ file, line: lineOf(node.start), text, why: how ? 'dictionary' : 'not gated' })
      }
      for (const key of Object.keys(node)) {
        if (key === 'parent') continue
        const v = node[key]
        if (Array.isArray(v)) v.forEach(visit); else if (v && typeof v === 'object' && typeof v.type === 'string') visit(v)
      }
      stack.pop()
    }
    visit(ast)
  }
  return found
}
if (process.argv[1]?.endsWith('langAudit.mjs')) {
  const found = audit()
  const by = {}
  for (const f of found) (by[f.file] ??= []).push(f)
  for (const [file, list] of Object.entries(by).sort((a, b) => b[1].length - a[1].length)) console.log(list.length, file)
  console.log('TOTAL', found.length)
}
