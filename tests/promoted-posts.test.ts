import { expect, test } from "bun:test";

async function visiblePosts(view: Bun.WebView) {
  await view.evaluate(
    "new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))",
  );
  return view.evaluate<string[]>(`
    Array.from(document.querySelectorAll("li > div > article"))
      .filter(article => article.getClientRects().length > 0)
      .map(article => article.closest("li").id)
  `);
}

const engines =
  process.platform === "darwin" ? ["chrome", "webkit"] : ["chrome"];

test.each(engines)(
  "carousel ads, boost dialogs and rocket badges collapse their own rows in %s",
  async (engine) => {
    const { outputs } = await Bun.build({
      entrypoints: [`${import.meta.dir}/../src/content.ts`],
      target: "browser",
      format: "iife",
    });
    const content = outputs[0];
    if (!content) throw new Error("Missing content script bundle");

    const adLink = '<a href="/shop">Ad</a>';
    const menu = '<button aria-label="More" aria-haspopup="menu">…</button>';
    const boost =
      '<button aria-haspopup="dialog" aria-label="View boost details">Boosted by Example</button>';
    const rocket =
      '<span><svg data-icon="icon-rocket" aria-hidden="true"></svg></span>';
    const badge = `<span>${rocket}<div>Boosted</div></span>`;
    const html = `<!doctype html><script>${await content.text()}</script><ul>
    <li data-index="0" id="shop"><div><article>
      <div><a href="/shop">Shop</a><div>${adLink}${menu}</div></div>
      <p>Shop our best sellers.</p><a href="/product">Product</a>
    </article></div></li>
    <li data-index="1" id="boost"><div role="article" data-navigation-stop><article>
      <div>${boost}</div><p>A boosted post</p>
    </article></div></li>
    <li data-index="2" id="badge"><div role="article" data-navigation-stop
        data-href="/author/status/123" aria-labelledby="post-promoted post-author post-text">
      <article role="none">
        ${badge}
        <div><a id="post-author" href="/author">Author</a><p id="post-text">A post</p></div>
      </article>
    </div></li>
    <li data-index="3" id="organic"><div role="article" data-navigation-stop><article>
      <span>${rocket}<div>Other label</div></span>
      <div><a href="/author">Ad</a></div>
      <p id="organic-text"><span>Boosted</span> by Example ${adLink}${menu}</p>
      <div data-slot="embedded-tweet-frame"><article>${badge}${boost}${adLink}${menu}</article></div>
    </article></div></li>
  </ul>`;
    await using view = new Bun.WebView({
      backend: engine === "webkit" ? "webkit" : { type: "chrome", url: false },
    });
    await view.navigate(
      `data:text/html;charset=utf-8,${encodeURIComponent(html)}`,
    );
    expect(await visiblePosts(view)).toEqual(["organic"]);

    for (const id of ["shop", "boost", "badge"]) {
      await view.click(`#${id} [aria-label="Show promoted post"]`);
      expect(await visiblePosts(view)).toEqual([id, "organic"]);
      await view.click(`#${id} [aria-label="Hide promoted post"]`);
      expect(await visiblePosts(view)).toEqual(["organic"]);
    }

    await view.evaluate(
      'document.querySelector("#shop").removeAttribute("data-index")',
    );
    expect(await visiblePosts(view)).toEqual(["shop", "organic"]);
    await view.evaluate(
      'document.querySelector("#shop").setAttribute("data-index", "4")',
    );
    expect(await visiblePosts(view)).toEqual(["organic"]);

    // X can reuse the same list item for a different post as the reader scrolls.
    await view.evaluate(
      'document.querySelector("#shop article").replaceChildren("An ordinary replacement post")',
    );
    expect(await visiblePosts(view)).toEqual(["shop", "organic"]);
    expect(
      await view.evaluate('document.querySelector("#shop button") === null'),
    ).toBe(true);
  },
);
