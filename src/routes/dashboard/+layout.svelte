<script lang="ts">
  import { page } from '$app/stores';
  import '$lib/bank.css';

  /**
   * Shell for every dashboard page (the Diraco Pay banking app): a side menu and the page next to it, inside the same
   * container as the navbar, so the edges line up with the logo and the account button.
   * On tablets and phones the menu becomes a row of tabs above the page.
   */
  $: user = $page.data.user;
  $: firstName = (user?.displayName ?? '').split(' ')[0] || 'there';
  $: path = $page.url.pathname;

  const main = [
    { href: '/dashboard', label: 'Overview', icon: 'M3 12l9-8 9 8M5 10v10h14V10' },
    { href: '/dashboard/accounts', label: 'Accounts', icon: 'M3 7h18v12H3zM3 11h18M7 15h3' },
    { href: '/dashboard/send', label: 'Send', icon: 'M5 12h14M13 6l6 6-6 6' },
    { href: '/dashboard/receive', label: 'Receive', icon: 'M19 12H5M11 6l-6 6 6 6' },
    { href: '/dashboard/card', label: 'Card', icon: 'M3 6h18v12H3zM3 10h18M7 15h4' },
    { href: '/dashboard/activity', label: 'Activity', icon: 'M3 12h4l3-8 4 16 3-8h4' },
    { href: '/dashboard/receipts', label: 'Invoices', icon: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6' },
    { href: '/dashboard/profile', label: 'Profile', icon: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0' }
  ];
  const more = [
    { href: '/blog', label: 'Blog', icon: 'M5 4h14v16H5zM8 8h8M8 12h8M8 16h5' },
    { href: '/help', label: 'Help', icon: 'M12 18h.01M9.1 9a3 3 0 1 1 4.2 2.7c-.8.4-1.3 1.1-1.3 2v.3M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z' },
    { href: '/app', label: 'Get the App', icon: 'M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2' }
  ];
</script>

<div class="dash-bg">
  <div class="container dash">
    <aside class="side" aria-label="Dashboard menu">
      <div class="who">
        {#if user?.avatarUrl}
          <img src={user.avatarUrl} alt="" class="avatar" />
        {:else}
          <span class="avatar initials" aria-hidden="true">{firstName.charAt(0).toUpperCase()}</span>
        {/if}
        <span class="who-text"><b>{user?.displayName}</b><em>{user?.email}</em></span>
      </div>

      <nav class="tabs">
        {#each main as item}
          {@const active = path === item.href}
          <a href={item.href} class="side-link" class:active aria-current={active ? 'page' : undefined}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={item.icon} /></svg>
            {item.label}
          </a>
        {/each}
      </nav>

      <nav class="more" aria-label="More">
        <p class="more-title">More</p>
        {#each more as item}
          <a href={item.href} class="side-link">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={item.icon} /></svg>
            {item.label}
          </a>
        {/each}
      </nav>

      <form method="POST" action="/auth/logout" class="side-out">
        <button type="submit" class="side-link">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10" /></svg>
          Sign out
        </button>
      </form>
    </aside>

    <div class="page">
      <slot />
    </div>
  </div>
</div>

<style>
  .dash-bg {
    flex: 1;
    background: #ffffff;
  }

  .dash {
    display: grid;
    grid-template-columns: 14.5rem minmax(0, 1fr);
    gap: 2.5rem;
    padding-block: 2.5rem 4rem;
  }

  /* ---------- side menu (a white block, edges on the navbar's lines) ---------- */
  .side {
    position: sticky;
    top: 6rem;
    align-self: start;
    display: flex;
    flex-direction: column;
    gap: 1.25rem;
    padding: 1.25rem 0.75rem;
    border-radius: var(--radius-xl);
    background: var(--ad-band);
  }

  .who {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    min-width: 0;
    padding: 0 0.5rem;
  }

  .avatar {
    flex: none;
    width: 2.5rem;
    height: 2.5rem;
    border-radius: 50%;
    object-fit: cover;
  }

  .initials {
    display: grid;
    place-items: center;
    background: var(--ad-ink);
    color: #ffffff;
    font-family: var(--ad-heading-font);
    font-weight: 600;
  }

  .who-text {
    display: grid;
    min-width: 0;
    font-size: 0.875rem;
  }

  .who-text b,
  .who-text em {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .who-text em {
    font-style: normal;
    font-size: 0.75rem;
    color: var(--ad-muted);
  }

  .tabs,
  .more {
    display: grid;
    gap: 0.25rem;
  }

  .more {
    padding-top: 1rem;
    border-top: 1px dashed var(--ad-line);
  }

  .more-title {
    margin: 0 0 0.25rem;
    padding: 0 0.75rem;
    font-size: 0.6875rem;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--ad-muted);
  }

  .side-link {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    width: 100%;
    padding: 0.625rem 0.75rem;
    border: 0;
    border-radius: var(--radius-md);
    background: none;
    font: inherit;
    font-size: 0.9375rem;
    font-weight: 500;
    color: var(--ad-muted);
    text-decoration: none;
    white-space: nowrap;
    cursor: pointer;
  }

  .side-link:hover {
    background: var(--ad-fill-hover);
    color: var(--ad-ink);
  }

  .side-link.active {
    background: var(--ad-ink);
    color: #ffffff;
  }

  .side-out {
    padding-top: 0.75rem;
    border-top: 1px dashed var(--ad-line);
  }

  .page {
    min-width: 0;
  }

  /* tablets and phones: the menu becomes a scrollable row of tabs */
  @media (max-width: 960px) {
    .dash {
      grid-template-columns: minmax(0, 1fr);
      gap: 1.5rem;
      padding-top: 1.5rem;
    }

    .side {
      position: static;
      padding: 0.375rem;
      border-radius: 999px;
    }

    .who,
    .more,
    .side-out {
      display: none;
    }

    .tabs {
      display: flex;
      overflow-x: auto;
      scrollbar-width: none;
    }

    .tabs::-webkit-scrollbar {
      display: none;
    }

    .tabs .side-link {
      flex: 1 0 auto;
      justify-content: center;
      width: auto;
      border-radius: 999px;
      font-size: 0.875rem;
    }
  }

  @media (max-width: 640px) {
    .tabs .side-link svg {
      display: none;
    }
  }
</style>
