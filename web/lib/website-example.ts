/** A small page to start with. It loads nothing from elsewhere. */
export const exampleWebsite = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Corner bakery</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; background: #fbf6ee; color: #33251a; font: 16px/1.5 system-ui, sans-serif; }
  header { display: flex; flex-wrap: wrap; gap: 8px 24px; align-items: center; padding: 16px 24px; background: #fff; }
  .logo { margin-right: auto; font-weight: 700; font-size: 20px; }
  nav { display: flex; gap: 16px; }
  a { color: #9a4a12; }
  .intro { padding: 32px 24px; }
  h1 { margin: 0 0 8px; font-size: 32px; line-height: 1.15; }
  .button { display: inline-block; margin-top: 8px; padding: 10px 18px; border-radius: 8px; background: #9a4a12; color: #fff; text-decoration: none; }
  .goods { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 16px; padding: 0 24px 24px; }
  .goods article { padding: 16px; border-radius: 12px; background: #fff; }
  .goods h2 { margin: 0; font-size: 18px; }
  .goods p { margin: 4px 0 0; }
  footer { padding: 16px 24px; border-top: 1px solid #e6d9c6; }
</style>
</head>
<body>
  <header>
    <div class="logo">Corner bakery</div>
    <nav><a href="#bread">Bread</a><a href="#cakes">Cakes</a><a href="#hours">Hours</a></nav>
  </header>
  <section class="intro">
    <h1>Fresh bread from six in the morning</h1>
    <p>We bake on site every day, and <a href="#hours">close when the shelves are empty</a>.</p>
    <a class="button" href="#order">Order for tomorrow</a>
  </section>
  <section class="goods">
    <article><h2>Rye loaf</h2><p>Dark crust, two days old dough.</p></article>
    <article><h2>Plum cake</h2><p>From September to November.</p></article>
    <article><h2>Seed roll</h2><p>Sunflower, sesame and linseed.</p></article>
  </section>
  <footer id="hours">Tuesday to Saturday, 6 to 13</footer>
</body>
</html>`;
