/**
 * 极简语法高亮：给首页的静态示例代码加上 .k / .s / .c / .f 样式。
 * 先整体转义 HTML，再按「注释 | 字符串 | 关键字 | 函数调用」一次扫描，互不嵌套。
 * 只用于我们自己写死的示例代码，不处理用户输入。
 */
const KEYWORDS = "import|from|export|async|function|const|await|return|if|not|def|new|true|false";
const TOKEN = new RegExp(
  [
    String.raw`(\/\/[^\n]*|#[^\n{]*$)`,                    // 1 注释：// … 或行尾 # …
    String.raw`("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|\x60[^\x60]*\x60)`, // 2 字符串
    String.raw`\b(${KEYWORDS})\b`,                          // 3 关键字
    String.raw`\b([A-Za-z_]\w*)(?=\()`,                     // 4 函数名
  ].join("|"),
  "gm",
);

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function highlight(code: string): string {
  let out = "";
  let last = 0;
  for (const m of code.matchAll(TOKEN)) {
    out += esc(code.slice(last, m.index));
    const [text, comment, str, kw, fn] = m;
    const cls = comment ? "c" : str ? "s" : kw ? "k" : fn ? "f" : "";
    out += cls ? `<span class="${cls}">${esc(text)}</span>` : esc(text);
    last = m.index! + text.length;
  }
  return out + esc(code.slice(last));
}
