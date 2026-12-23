import { test } from "node:test";
import assert from "node:assert/strict";
import { highlight } from "./highlight.ts";

test("highlights strings, comments, keywords and calls; escapes html", () => {
  assert.equal(highlight(`const a = "x<y" // hi`), `<span class="k">const</span> a = <span class="s">"x&lt;y"</span> <span class="c">// hi</span>`);
  assert.equal(highlight(`print(a)  # done`), `<span class="f">print</span>(a)  <span class="c"># done</span>`);
  assert.equal(highlight(`"// not a comment"`), `<span class="s">"// not a comment"</span>`);
  assert.equal(highlight(`a & b`), `a &amp; b`);
});
