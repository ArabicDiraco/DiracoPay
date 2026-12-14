<script lang="ts">
  import { invalidateAll } from '$app/navigation';
  import {
    SITE_SECTIONS,
    SITE_TEXT_FIELDS,
    type SiteContentSection,
    type SiteDirection,
    type SiteLanguage
  } from '$lib/siteContent';

  export let initialSnapshot: {
    defaultLanguage: string;
    languages: SiteLanguage[];
    overrides: Record<string, Record<string, string>>;
    updatedAt: string | null;
    updatedBy: string | null;
  };
  export let initialDictionaries: Record<string, Record<string, string>>;

  let snapshot = initialSnapshot;
  let dictionaries = initialDictionaries;

  let activeLang = snapshot.defaultLanguage || 'en';
  let activeSection: SiteContentSection = 'home';
  let search = '';
  let draft: Record<string, string> = { ...(dictionaries[activeLang] ?? {}) };

  let saving = false;
  let errorMsg = '';
  let successMsg = '';

  // Add new language form
  let showAddLang = false;
  let newCode = '';
  let newName = '';
  let newNative = '';
  let newDir: SiteDirection = 'ltr';
  let addingLang = false;

  $: activeLangObj = snapshot.languages.find((l) => l.code === activeLang) ?? snapshot.languages[0];
  $: enDict = dictionaries.en ?? {};
  $: langOverrides = snapshot.overrides[activeLang] ?? {};

  $: visibleFields = SITE_TEXT_FIELDS.filter((f) => {
    const q = search.trim().toLowerCase();
    if (q) {
      const val = (draft[f.key] ?? '').toLowerCase();
      const enVal = (enDict[f.key] ?? '').toLowerCase();
      return (
        f.label.toLowerCase().includes(q) ||
        f.key.toLowerCase().includes(q) ||
        val.includes(q) ||
        enVal.includes(q)
      );
    }
    return f.section === activeSection;
  });

  function selectLang(code: string) {
    activeLang = code;
    draft = { ...(dictionaries[code] ?? {}) };
    errorMsg = '';
    successMsg = '';
  }

  async function saveChanges() {
    saving = true;
    errorMsg = '';
    successMsg = '';
    try {
      const res = await fetch('/admin/api/content', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ lang: activeLang, entries: draft })
      });
      const data = (await res.json()) as {
        snapshot?: typeof snapshot;
        dictionaries?: typeof dictionaries;
        message?: string;
      };
      if (!res.ok || !data.snapshot || !data.dictionaries) {
        throw new Error(data.message || 'Could not save changes.');
      }
      snapshot = data.snapshot;
      dictionaries = data.dictionaries;
      draft = { ...(dictionaries[activeLang] ?? {}) };
      successMsg = `Saved ${activeLangObj?.name ?? activeLang} copy. All pages are now updated.`;
      await invalidateAll();
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : 'Could not save changes.';
    } finally {
      saving = false;
    }
  }

  async function runAction(payload: Record<string, unknown>, message: string) {
    errorMsg = '';
    successMsg = '';
    try {
      const res = await fetch('/admin/api/content', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = (await res.json()) as {
        snapshot?: typeof snapshot;
        dictionaries?: typeof dictionaries;
        message?: string;
      };
      if (!res.ok || !data.snapshot || !data.dictionaries) {
        throw new Error(data.message || 'Action failed.');
      }
      snapshot = data.snapshot;
      dictionaries = data.dictionaries;
      draft = { ...(dictionaries[activeLang] ?? {}) };
      successMsg = message;
      await invalidateAll();
    } catch (err) {
      errorMsg = err instanceof Error ? err.message : 'Action failed.';
    }
  }

  async function addLanguage() {
    if (!newCode.trim() || !newName.trim() || addingLang) return;
    addingLang = true;
    const code = newCode.trim().toLowerCase();
    await runAction(
      {
        action: 'addLanguage',
        code,
        name: newName.trim(),
        nativeName: newNative.trim() || newName.trim(),
        dir: newDir
      },
      `Added language "${newName.trim()}" (${code}).`
    );
    addingLang = false;
    if (!errorMsg) {
      newCode = '';
      newName = '';
      newNative = '';
      newDir = 'ltr';
      showAddLang = false;
      selectLang(code);
    }
  }

  async function resetCurrentSection() {
    if (!confirm(`Reset all "${activeSection}" texts for ${activeLangObj?.name ?? activeLang} back to built-in defaults?`)) return;
    await runAction(
      { action: 'resetSection', lang: activeLang, section: activeSection },
      `Reset ${activeSection} (${activeLang}) to default copy.`
    );
  }
</script>

<div class="cms-root">
  {#if errorMsg}<p class="alert alert--error" role="alert">{errorMsg}</p>{/if}
  {#if successMsg}<p class="alert alert--success" role="status">{successMsg}</p>{/if}

  <!-- Languages Manager -->
  <section class="bk-panel">
    <div class="cms-head">
      <div>
        <h2>Site Languages</h2>
        <p class="cms-muted">Control which languages appear in the site header switcher and which language is the default.</p>
      </div>
      <button type="button" class="btn btn--secondary btn--sm" on:click={() => (showAddLang = !showAddLang)}>
        {showAddLang ? 'Close' : '+ Add language'}
      </button>
    </div>

    {#if showAddLang}
      <form class="add-lang-form" on:submit|preventDefault={addLanguage}>
        <input class="input" bind:value={newCode} placeholder="Code (e.g. nl, fr)" maxlength="10" required aria-label="Language code" />
        <input class="input" bind:value={newName} placeholder="English name (e.g. Dutch)" required aria-label="Language name" />
        <input class="input" bind:value={newNative} placeholder="Native label (e.g. Nederlands)" aria-label="Native label" />
        <select class="input" bind:value={newDir} aria-label="Text direction">
          <option value="ltr">Left-to-right (LTR)</option>
          <option value="rtl">Right-to-left (RTL)</option>
        </select>
        <button class="btn btn--sm" disabled={addingLang}>{addingLang ? 'Adding…' : 'Add'}</button>
      </form>
    {/if}

    <div class="lang-grid">
      {#each snapshot.languages as l (l.code)}
        {@const customCount = Object.keys(snapshot.overrides[l.code] ?? {}).length}
        <div class="lang-card" class:disabled={!l.enabled}>
          <div class="lang-card-top">
            <div>
              <strong>{l.nativeName}</strong>
              <span class="cms-sub">{l.name} · <code>{l.code}</code> · {l.dir.toUpperCase()}</span>
            </div>
            {#if snapshot.defaultLanguage === l.code}
              <span class="bk-status active">Default</span>
            {:else if l.enabled}
              <span class="bk-status">Active</span>
            {:else}
              <span class="bk-status closed">Off</span>
            {/if}
          </div>
          <p class="cms-sub">{customCount} custom {customCount === 1 ? 'override' : 'overrides'}</p>
          <div class="lang-card-actions">
            <button type="button" class="cms-link" on:click={() => selectLang(l.code)}>Edit copy</button>
            {#if snapshot.defaultLanguage !== l.code}
              <button
                type="button"
                class="cms-link"
                on:click={() => runAction({ action: 'setDefaultLanguage', code: l.code }, `${l.name} is now the default language.`)}
              >
                Set default
              </button>
              <button
                type="button"
                class="cms-link"
                on:click={() =>
                  runAction(
                    { action: 'toggleLanguage', code: l.code, enabled: !l.enabled },
                    `${l.name} switched ${l.enabled ? 'off' : 'on'}.`
                  )}
              >
                {l.enabled ? 'Disable' : 'Enable'}
              </button>
            {/if}
          </div>
        </div>
      {/each}
    </div>
  </section>

  <!-- Live Copy Editor -->
  <section class="bk-panel">
    <div class="cms-head">
      <div>
        <h2>Page Copy Editor — {activeLangObj?.nativeName ?? activeLang} ({activeLang})</h2>
        <p class="cms-muted">
          Edit any text shown on Diraco Pay. Changes save to the server store and go live across all pages immediately.
        </p>
      </div>
      <div class="editor-lang-pills" role="tablist" aria-label="Editing language">
        {#each snapshot.languages as l (l.code)}
          <button type="button" class:on={activeLang === l.code} on:click={() => selectLang(l.code)}>
            {l.nativeName} ({l.code})
          </button>
        {/each}
      </div>
    </div>

    <div class="cms-controls">
      <div class="section-tabs" role="tablist" aria-label="Site section">
        {#each SITE_SECTIONS as sec (sec.id)}
          <button
            type="button"
            class:on={!search.trim() && activeSection === sec.id}
            on:click={() => {
              search = '';
              activeSection = sec.id;
            }}
          >
            {sec.label}
          </button>
        {/each}
      </div>
      <input
        class="input cms-search"
        type="search"
        bind:value={search}
        placeholder="Search any text or key…"
        aria-label="Search site copy"
      />
    </div>

    <form class="fields-form" on:submit|preventDefault={saveChanges}>
      {#if visibleFields.length === 0}
        <p class="bk-empty">No matching text fields.</p>
      {:else}
        <div class="fields-list">
          {#each visibleFields as field (field.key)}
            {@const isOverridden = Boolean(langOverrides[field.key])}
            <label class="field-item">
              <span class="field-top">
                <strong>{field.label}</strong>
                <span class="field-meta">
                  <code>{field.key}</code>
                  {#if isOverridden}<span class="custom-pill">Edited</span>{/if}
                </span>
              </span>
              {#if activeLang !== 'en' && enDict[field.key]}
                <span class="en-ref">EN: {enDict[field.key]}</span>
              {/if}
              {#if field.multiline}
                <textarea
                  class="input field-textarea"
                  rows="3"
                  dir={activeLangObj?.dir ?? 'ltr'}
                  bind:value={draft[field.key]}
                ></textarea>
              {:else}
                <input
                  class="input"
                  dir={activeLangObj?.dir ?? 'ltr'}
                  bind:value={draft[field.key]}
                />
              {/if}
            </label>
          {/each}
        </div>
      {/if}

      <div class="save-bar">
        <button type="submit" class="btn" disabled={saving}>
          {saving ? 'Saving…' : `Save ${activeLangObj?.name ?? activeLang} changes`}
        </button>
        {#if !search.trim()}
          <button type="button" class="btn btn--secondary" on:click={resetCurrentSection}>
            Reset section to defaults
          </button>
        {/if}
        {#if snapshot.updatedAt}
          <span class="cms-sub">Last saved by {snapshot.updatedBy ?? 'staff'}</span>
        {/if}
      </div>
    </form>
  </section>
</div>

<style>
  .cms-root { display: grid; gap: 1.5rem; }
  .cms-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; flex-wrap: wrap; margin-bottom: 1rem; }
  .cms-head h2 { margin: 0; }
  .cms-muted { margin: 0.3rem 0 0; color: var(--ad-muted); font-size: 0.875rem; }
  .cms-sub { display: block; font-size: 0.78rem; color: var(--ad-muted); }

  .add-lang-form {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr));
    gap: 0.5rem;
    padding: 0.875rem;
    border-radius: 12px;
    background: var(--ad-fill);
    margin-bottom: 1rem;
  }

  .lang-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr));
    gap: 0.875rem;
  }

  .lang-card {
    padding: 1rem;
    border-radius: 14px;
    border: 1px solid var(--ad-border);
    background: #ffffff;
    display: grid;
    gap: 0.5rem;
  }

  .lang-card.disabled { opacity: 0.65; background: #fafbfc; }
  .lang-card-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 0.5rem; }
  .lang-card-actions { display: flex; gap: 0.75rem; flex-wrap: wrap; margin-top: 0.25rem; }
  .cms-link { border: 0; background: none; padding: 0; font: inherit; font-size: 0.8125rem; font-weight: 600; color: var(--ad-ink); text-decoration: underline; cursor: pointer; }

  .editor-lang-pills,
  .section-tabs {
    display: flex;
    gap: 0.3rem;
    flex-wrap: wrap;
  }

  .editor-lang-pills button,
  .section-tabs button {
    border: 1px solid transparent;
    background: var(--ad-fill);
    color: var(--ad-muted);
    font: inherit;
    font-size: 0.8rem;
    font-weight: 600;
    padding: 0.4rem 0.75rem;
    border-radius: 999px;
    cursor: pointer;
  }

  .editor-lang-pills button.on,
  .section-tabs button.on {
    background: var(--ad-ink);
    color: #ffffff;
  }

  .cms-controls {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.75rem;
    flex-wrap: wrap;
    margin-bottom: 1.25rem;
    padding-bottom: 1rem;
    border-bottom: 1px solid var(--ad-line);
  }

  .cms-search { max-width: 17rem; }

  .fields-list {
    display: grid;
    gap: 1rem;
  }

  .field-item {
    display: grid;
    gap: 0.35rem;
    padding: 0.875rem 1rem;
    border-radius: 12px;
    background: #fafbfc;
    border: 1px solid var(--ad-line);
  }

  .field-top {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
    font-size: 0.875rem;
  }

  .field-meta { display: inline-flex; align-items: center; gap: 0.4rem; font-size: 0.75rem; color: var(--ad-muted); }
  .custom-pill { padding: 0.1rem 0.45rem; border-radius: 999px; background: var(--ad-notice-bg); color: #5b4a2c; font-weight: 600; }
  .en-ref { font-size: 0.78rem; color: var(--ad-muted); }
  .field-item .input { background: #ffffff; border: 1px solid var(--ad-border); }
  .field-textarea { resize: vertical; font-family: inherit; line-height: 1.5; }

  .save-bar {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    flex-wrap: wrap;
    margin-top: 1.5rem;
    padding-top: 1rem;
    border-top: 1px solid var(--ad-line);
  }
</style>
