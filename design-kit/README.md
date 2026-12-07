# Path design kit

Drop Path’s look into another project. Black page, white type, thin lines, square corners, Geist.

```bash
curl -fsSL https://raw.githubusercontent.com/conconthecoder/path/main/design-kit/install.sh | sh
```

That writes `design/` (CSS, tokens, Tailwind preset, the mark, a specimen page) and `.cursor/rules/design-profile.mdc`. It appends a short block to `AGENTS.md` and `CLAUDE.md`, or creates those files. Run it again and it leaves existing files alone. `--force` replaces them.

```bash
curl -fsSL https://raw.githubusercontent.com/conconthecoder/path/main/design-kit/install.sh | sh -s -- --ref v1.0.0
curl -fsSL https://raw.githubusercontent.com/conconthecoder/path/main/design-kit/install.sh | sh -s -- --force
sh design-kit/install.sh --dest ../other-app
node design-kit/install.mjs --dest ../other-app
```

Then import the stylesheet once:

```html
<link rel="stylesheet" href="design/path-design.css" />
```

```html
<div class="path-shell">
  <header class="path-header">
    <a class="path-brand" href="/">
      <img class="path-mark" src="design/mark.svg" alt="" />
      Notes
    </a>
    <button class="path-btn path-btn-text" type="button">Export</button>
  </header>
  <main id="content">
    <h1 class="path-empty-title">No notes yet</h1>
    <p class="path-empty-body">Write the first one. It stays on this device.</p>
    <form class="path-form" style="margin-top: 4rem">
      <div class="path-field">
        <label class="path-field-label" for="title">Title</label>
        <input class="path-input" id="title" type="text" />
      </div>
      <button class="path-btn path-btn-solid" type="submit">Add note</button>
    </form>
  </main>
</div>
```

[DESIGN.md](DESIGN.md) is the whole profile in one file: every color, size, state, and rule, plus a prompt block at the top you can paste into an agent. It stands alone without the CSS. Open [example.html](example.html) for the components. Tokens for other tools are in [tokens.json](tokens.json). Tailwind v3 can take [tailwind.preset.js](tailwind.preset.js) as a `presets` entry; the CSS still has to load.
