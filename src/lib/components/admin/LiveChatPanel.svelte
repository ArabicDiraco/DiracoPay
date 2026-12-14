<script lang="ts">
  import { onDestroy, onMount, tick } from 'svelte';
  import {
    chatStatusLabel,
    platformLabel,
    shortTime,
    type ChatConversation,
    type ChatConversationStatus,
    type ChatMessage,
    type ChatRealtimeEvent,
    type ChatSdkKey
  } from '$lib/liveChat';

  export let staffEmail: string;
  export let siteUrl: string;
  export let initialConversations: ChatConversation[] = [];
  export let initialCounts = { open: 0, pending: 0, resolved: 0, unread: 0 };
  export let initialKeys: ChatSdkKey[] = [];

  let conversations: ChatConversation[] = [...initialConversations];
  let counts = { ...initialCounts };
  let keys: ChatSdkKey[] = [...initialKeys];

  let statusFilter: 'open' | 'pending' | 'resolved' | 'all' = 'open';
  let searchQuery = '';
  let selectedId: string | null = conversations[0]?.id ?? null;
  let selectedConversation: ChatConversation | null = conversations[0] ?? null;
  let messages: ChatMessage[] = [];
  let loadingThread = false;

  let draft = '';
  let internalNote = false;
  let sending = false;
  let bannerError = '';
  let bannerSuccess = '';

  let streamStatus: 'connecting' | 'live' | 'reconnecting' = 'connecting';
  let customerTyping = false;
  let customerTypingTimer: ReturnType<typeof setTimeout> | null = null;
  let agentTypingTimer: ReturnType<typeof setTimeout> | null = null;
  let agentTypingSent = false;

  // SDK setup & key management drawer
  let showSdkPanel = keys.filter((k) => !k.revokedAt).length === 0;
  let newKeyName = 'Diraco iOS App';
  let creatingKey = false;
  let freshlyCreatedSecret = '';
  let copiedItem = '';

  // Built-in iOS SDK Simulator (talks to real /api/v1/live-chat/* endpoints)
  let showSimulator = false;
  let simKey = '';
  let simName = 'Omar Al Mansoori';
  let simEmail = 'omar@example.com';
  let simDevice = 'iPhone 16 Pro';
  let simOs = 'iOS 18.2';
  let simSessionToken = '';
  let simConversationId = '';
  let simMessages: ChatMessage[] = [];
  let simDraft = '';
  let simAgentTyping = false;
  let simConnecting = false;
  let simError = '';
  let simEventSource: EventSource | null = null;

  let adminEventSource: EventSource | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let threadScrollEl: HTMLDivElement | null = null;

  const quickReplies = [
    'Hi! How can I help you today?',
    'Let me check that for you right away.',
    'Thanks for reaching out — is there anything else I can help with?'
  ];

  $: filteredConversations = conversations
    .filter((c) => (statusFilter === 'all' ? true : c.status === statusFilter))
    .filter((c) => {
      const q = searchQuery.trim().toLowerCase();
      if (!q) return true;
      return [c.customer.name, c.customer.email ?? '', c.subject ?? '', c.lastMessagePreview, c.id]
        .join(' ')
        .toLowerCase()
        .includes(q);
    })
    .sort((a, b) => Date.parse(b.lastMessageAt) - Date.parse(a.lastMessageAt));

  $: recomputeCounts(conversations);

  function recomputeCounts(list: ChatConversation[]) {
    const next = { open: 0, pending: 0, resolved: 0, unread: 0 };
    for (const c of list) {
      next[c.status]++;
      next.unread += c.unreadForAgent;
    }
    counts = next;
  }

  function upsertConversation(updated: ChatConversation) {
    const idx = conversations.findIndex((c) => c.id === updated.id);
    if (idx === -1) {
      conversations = [updated, ...conversations];
    } else {
      const copy = [...conversations];
      copy[idx] = updated;
      conversations = copy;
    }
    if (selectedId === updated.id) {
      selectedConversation = updated;
    }
  }

  async function scrollThreadToBottom() {
    await tick();
    if (threadScrollEl) {
      threadScrollEl.scrollTop = threadScrollEl.scrollHeight;
    }
  }

  async function selectConversation(id: string) {
    selectedId = id;
    customerTyping = false;
    loadingThread = true;
    bannerError = '';
    try {
      const res = await fetch(`/admin/api/live-chat/conversations/${encodeURIComponent(id)}`);
      if (!res.ok) throw new Error('Could not load conversation.');
      const payload = (await res.json()) as { conversation: ChatConversation; messages: ChatMessage[] };
      selectedConversation = payload.conversation;
      upsertConversation(payload.conversation);
      messages = payload.messages;
      await scrollThreadToBottom();
      if (payload.conversation.unreadForAgent > 0) {
        void fetch(`/admin/api/live-chat/conversations/${encodeURIComponent(id)}/read`, { method: 'POST' });
      }
    } catch (err) {
      bannerError = err instanceof Error ? err.message : 'Failed to open conversation.';
    } finally {
      loadingThread = false;
    }
  }

  async function refreshList() {
    const res = await fetch('/admin/api/live-chat/conversations?status=all');
    if (!res.ok) return;
    const data = (await res.json()) as { conversations: ChatConversation[]; keys: ChatSdkKey[] };
    conversations = data.conversations;
    keys = data.keys;
    if (selectedId) {
      const match = conversations.find((c) => c.id === selectedId);
      if (match) selectedConversation = match;
    }
  }

  function connectAdminStream() {
    if (adminEventSource) {
      adminEventSource.close();
      adminEventSource = null;
    }
    streamStatus = 'connecting';
    const es = new EventSource('/admin/api/live-chat/stream');
    adminEventSource = es;

    const handleEvent = (raw: MessageEvent<string>) => {
      try {
        const event = JSON.parse(raw.data) as ChatRealtimeEvent;
        if (event.type === 'hello') {
          streamStatus = 'live';
        } else if (event.type === 'conversation.updated') {
          upsertConversation(event.conversation);
        } else if (event.type === 'message.created') {
          upsertConversation(event.conversation);
          if (selectedId === event.conversation.id) {
            if (!messages.some((m) => m.id === event.message.id)) {
              messages = [...messages, event.message];
              void scrollThreadToBottom();
            }
            if (event.message.senderRole === 'customer') {
              customerTyping = false;
              void fetch(`/admin/api/live-chat/conversations/${encodeURIComponent(event.conversation.id)}/read`, { method: 'POST' });
            }
          }
        } else if (event.type === 'typing' && event.senderRole === 'customer' && event.conversationId === selectedId) {
          customerTyping = event.isTyping;
          if (customerTypingTimer) clearTimeout(customerTypingTimer);
          if (event.isTyping) {
            customerTypingTimer = setTimeout(() => {
              customerTyping = false;
            }, 6000);
          }
        }
      } catch {
        // Ignore malformed SSE payload
      }
    };

    for (const type of ['hello', 'conversation.updated', 'message.created', 'typing', 'read']) {
      es.addEventListener(type, handleEvent as EventListener);
    }

    es.onerror = () => {
      streamStatus = 'reconnecting';
      es.close();
      if (reconnectTimer) clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(() => {
        void refreshList();
        connectAdminStream();
      }, 2500);
    };
  }

  async function sendReply() {
    if (!selectedId || !draft.trim() || sending) return;
    sending = true;
    bannerError = '';
    const body = draft.trim();
    const isInternal = internalNote;
    draft = '';
    sendAgentTyping(false);

    try {
      const res = await fetch(`/admin/api/live-chat/conversations/${encodeURIComponent(selectedId)}/messages`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          body,
          internal: isInternal,
          clientMessageId: `agent_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
        })
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { message?: string };
        throw new Error(err.message || 'Could not send message.');
      }
      const data = (await res.json()) as { conversation: ChatConversation; message: ChatMessage };
      upsertConversation(data.conversation);
      if (!messages.some((m) => m.id === data.message.id)) {
        messages = [...messages, data.message];
      }
      await scrollThreadToBottom();
    } catch (err) {
      draft = body;
      bannerError = err instanceof Error ? err.message : 'Could not send message.';
    } finally {
      sending = false;
    }
  }

  function sendAgentTyping(isTyping: boolean) {
    if (!selectedId || internalNote) return;
    if (agentTypingSent === isTyping && isTyping) return;
    agentTypingSent = isTyping;
    void fetch(`/admin/api/live-chat/conversations/${encodeURIComponent(selectedId)}/typing`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ isTyping })
    });
  }

  function onDraftInput() {
    if (!selectedId || internalNote) return;
    if (draft.trim().length > 0) {
      sendAgentTyping(true);
      if (agentTypingTimer) clearTimeout(agentTypingTimer);
      agentTypingTimer = setTimeout(() => sendAgentTyping(false), 3000);
    } else {
      sendAgentTyping(false);
    }
  }

  function onComposerKeydown(e: KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendReply();
    }
  }

  async function updateStatus(status: ChatConversationStatus) {
    if (!selectedId) return;
    const res = await fetch(`/admin/api/live-chat/conversations/${encodeURIComponent(selectedId)}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ status })
    });
    if (res.ok) {
      const data = (await res.json()) as { conversation: ChatConversation };
      upsertConversation(data.conversation);
    }
  }

  async function toggleAssign() {
    if (!selectedConversation) return;
    const nextAgent = selectedConversation.assignedAgent === staffEmail ? null : staffEmail;
    const res = await fetch(`/admin/api/live-chat/conversations/${encodeURIComponent(selectedConversation.id)}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ assignedAgent: nextAgent })
    });
    if (res.ok) {
      const data = (await res.json()) as { conversation: ChatConversation };
      upsertConversation(data.conversation);
    }
  }

  async function createSdkKey() {
    if (!newKeyName.trim() || creatingKey) return;
    creatingKey = true;
    bannerError = '';
    bannerSuccess = '';
    try {
      const res = await fetch('/admin/api/live-chat/keys', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: newKeyName.trim() })
      });
      const data = (await res.json()) as { key?: ChatSdkKey; secret?: string; message?: string };
      if (!res.ok || !data.key || !data.secret) {
        throw new Error(data.message || 'Could not create SDK key.');
      }
      keys = [data.key, ...keys];
      freshlyCreatedSecret = data.secret;
      simKey = data.secret;
      newKeyName = '';
      bannerSuccess = 'SDK key created. Copy it now — it is only shown once.';
    } catch (err) {
      bannerError = err instanceof Error ? err.message : 'Could not create SDK key.';
    } finally {
      creatingKey = false;
    }
  }

  async function revokeSdkKey(id: string) {
    if (!confirm('Revoke this SDK key? iOS apps using it will no longer be able to start new sessions.')) return;
    const res = await fetch(`/admin/api/live-chat/keys/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (res.ok) {
      const data = (await res.json()) as { key: ChatSdkKey };
      keys = keys.map((k) => (k.id === id ? data.key : k));
    }
  }

  async function copyText(label: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      copiedItem = label;
      setTimeout(() => {
        if (copiedItem === label) copiedItem = '';
      }, 2000);
    } catch {
      // Clipboard unavailable
    }
  }

  // ---- Built-in iOS SDK Simulator (uses public /api/v1/live-chat/* endpoints) ----

  async function startSimulatorSession() {
    simError = '';
    if (!simKey.trim()) {
      simError = 'Create or paste an SDK key (dlive_pk_...) first.';
      return;
    }
    simConnecting = true;
    try {
      const res = await fetch('/api/v1/live-chat/sessions', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-diraco-chat-key': simKey.trim()
        },
        body: JSON.stringify({
          subject: 'iOS App Support',
          customer: {
            name: simName.trim() || 'iOS Test User',
            email: simEmail.trim() || undefined,
            platform: 'ios',
            deviceModel: simDevice.trim() || 'iPhone 16 Pro',
            osVersion: simOs.trim() || 'iOS 18.2',
            appVersion: '1.0.0 (42)'
          },
          initialMessage: 'Hi! Testing live chat from the Diraco iOS SDK.'
        })
      });
      const data = (await res.json()) as {
        sessionToken?: string;
        conversation?: ChatConversation;
        messages?: ChatMessage[];
        message?: string;
      };
      if (!res.ok || !data.sessionToken || !data.conversation) {
        throw new Error(data.message || 'Could not start iOS session.');
      }
      simSessionToken = data.sessionToken;
      simConversationId = data.conversation.id;
      simMessages = data.messages ?? [];
      connectSimulatorStream();
      statusFilter = 'open';
      await selectConversation(data.conversation.id);
    } catch (err) {
      simError = err instanceof Error ? err.message : 'Simulator connection failed.';
    } finally {
      simConnecting = false;
    }
  }

  function connectSimulatorStream() {
    if (simEventSource) simEventSource.close();
    if (!simConversationId || !simSessionToken) return;
    const es = new EventSource(
      `/api/v1/live-chat/conversations/${encodeURIComponent(simConversationId)}/stream?session=${encodeURIComponent(simSessionToken)}`
    );
    simEventSource = es;
    es.addEventListener('message.created', (raw: Event) => {
      try {
        const event = JSON.parse((raw as MessageEvent<string>).data) as Extract<ChatRealtimeEvent, { type: 'message.created' }>;
        if (!simMessages.some((m) => m.id === event.message.id)) {
          simMessages = [...simMessages, event.message];
        }
        if (event.message.senderRole === 'agent') simAgentTyping = false;
      } catch {
        // ignore
      }
    });
    es.addEventListener('typing', (raw: Event) => {
      try {
        const event = JSON.parse((raw as MessageEvent<string>).data) as Extract<ChatRealtimeEvent, { type: 'typing' }>;
        if (event.senderRole === 'agent') simAgentTyping = event.isTyping;
      } catch {
        // ignore
      }
    });
  }

  async function sendSimulatorMessage() {
    if (!simConversationId || !simSessionToken || !simDraft.trim()) return;
    const body = simDraft.trim();
    simDraft = '';
    const res = await fetch(`/api/v1/live-chat/conversations/${encodeURIComponent(simConversationId)}/messages`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${simSessionToken}`
      },
      body: JSON.stringify({ body, clientMessageId: `ios_${Date.now()}` })
    });
    if (res.ok) {
      const data = (await res.json()) as { message: ChatMessage };
      if (!simMessages.some((m) => m.id === data.message.id)) {
        simMessages = [...simMessages, data.message];
      }
    }
  }

  function resetSimulator() {
    if (simEventSource) simEventSource.close();
    simEventSource = null;
    simSessionToken = '';
    simConversationId = '';
    simMessages = [];
    simAgentTyping = false;
  }

  $: swiftSnippet = `import SwiftUI
import DiracoLiveChat

struct SupportChatScreen: View {
    @StateObject private var chat = DiracoLiveChatClient(
        config: DiracoLiveChatConfig(
            baseURL: URL(string: "${siteUrl}")!,
            apiKey: "${freshlyCreatedSecret || 'dlive_pk_your_sdk_key_here'}"
        )
    )

    var body: some View {
        DiracoLiveChatView(
            client: chat,
            customer: ChatCustomerInput(
                externalUserId: currentUser.id,
                name: currentUser.fullName,
                email: currentUser.email
            )
        )
    }
}`;

  onMount(() => {
    connectAdminStream();
    if (selectedId) {
      void selectConversation(selectedId);
    }
  });

  onDestroy(() => {
    if (adminEventSource) adminEventSource.close();
    if (simEventSource) simEventSource.close();
    if (reconnectTimer) clearTimeout(reconnectTimer);
    if (customerTypingTimer) clearTimeout(customerTypingTimer);
    if (agentTypingTimer) clearTimeout(agentTypingTimer);
  });
</script>

<div class="lc-root">
  <!-- Summary & Action Strip -->
  <section class="bk-tiles">
    <div class="bk-tile">
      <span class="bk-asset">Open chats</span>
      <b>{counts.open}</b>
      <em>{counts.unread} unread messages</em>
    </div>
    <div class="bk-tile">
      <span class="bk-asset">Waiting</span>
      <b>{counts.pending}</b>
      <em>{counts.resolved} resolved</em>
    </div>
    <div class="bk-tile">
      <span class="bk-asset">iOS SDK keys</span>
      <b>{keys.filter((k) => !k.revokedAt).length} active</b>
      <em>{keys.length} total</em>
    </div>
    <div class="bk-tile">
      <span class="bk-asset">Realtime stream</span>
      <b class="lc-stream-label">
        <span class="lc-dot" class:live={streamStatus === 'live'}></span>
        {streamStatus === 'live' ? 'Connected' : streamStatus === 'connecting' ? 'Connecting' : 'Reconnecting'}
      </b>
      <em>Server-Sent Events (SSE)</em>
    </div>
  </section>

  <div class="lc-toolbar">
    <div class="lc-toolbar-left">
      <button type="button" class="btn btn--secondary btn--sm" on:click={() => (showSdkPanel = !showSdkPanel)}>
        {showSdkPanel ? 'Hide iOS SDK & Keys' : 'iOS SDK & Keys'}
      </button>
      <button type="button" class="btn btn--secondary btn--sm" on:click={() => (showSimulator = !showSimulator)}>
        {showSimulator ? 'Close iOS Simulator' : 'Test as iOS App'}
      </button>
    </div>
    <span class="lc-muted lc-small">SDK Endpoint: <code>{siteUrl}/api/v1/live-chat</code></span>
  </div>

  {#if bannerError}<p class="alert alert--error" role="alert">{bannerError}</p>{/if}
  {#if bannerSuccess}<p class="alert alert--success" role="status">{bannerSuccess}</p>{/if}

  <!-- iOS SDK & API Keys Drawer -->
  {#if showSdkPanel}
    <section class="bk-panel lc-sdk">
      <div class="lc-sdk-grid">
        <div>
          <h2>iOS SDK Keys</h2>
          <p class="lc-muted lc-small">
            Create a publishable SDK key (<code>dlive_pk_…</code>) for your iOS app. Each app user gets an isolated session token automatically.
          </p>

          <form class="lc-key-form" on:submit|preventDefault={createSdkKey}>
            <input class="input" bind:value={newKeyName} placeholder="Key name (e.g. Diraco iOS Production)" aria-label="SDK key name" />
            <button class="btn btn--sm" disabled={creatingKey || !newKeyName.trim()}>
              {creatingKey ? 'Creating…' : 'Create SDK key'}
            </button>
          </form>

          {#if freshlyCreatedSecret}
            <div class="lc-secret-box">
              <span class="lc-small"><strong>Copy your new SDK key</strong> (shown once):</span>
              <div class="bk-address">
                <code>{freshlyCreatedSecret}</code>
                <button type="button" class="bk-copy" on:click={() => copyText('secret', freshlyCreatedSecret)}>
                  {copiedItem === 'secret' ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>
          {/if}

          {#if keys.length}
            <ul class="bk-list">
              {#each keys as k (k.id)}
                <li class="bk-row">
                  <span class="bk-icon" aria-hidden="true">KEY</span>
                  <span class="bk-what">
                    <b>{k.name}</b>
                    <em><code>{k.prefix}</code> · {k.lastUsedAt ? `last used ${shortTime(k.lastUsedAt)}` : 'never used'}</em>
                  </span>
                  <span class="lc-key-actions">
                    {#if k.revokedAt}
                      <span class="bk-status closed">Revoked</span>
                    {:else}
                      <span class="bk-status active">Active</span>
                      <button type="button" class="lc-link-btn" on:click={() => revokeSdkKey(k.id)}>Revoke</button>
                    {/if}
                  </span>
                </li>
              {/each}
            </ul>
          {:else}
            <p class="bk-empty">No SDK keys yet. Create one above to connect your iOS app.</p>
          {/if}
        </div>

        <div>
          <div class="lc-code-head">
            <h2>Connect iOS App (Swift Package)</h2>
            <button type="button" class="bk-copy" on:click={() => copyText('swift', swiftSnippet)}>
              {copiedItem === 'swift' ? 'Copied' : 'Copy Swift'}
            </button>
          </div>
          <p class="lc-muted lc-small">
            Add <code>sdk/ios/DiracoLiveChat</code> in Xcode via <strong>File → Add Package Dependencies → Add Local…</strong> (zero third-party dependencies, iOS 15+).
          </p>
          <pre class="lc-code"><code>{swiftSnippet}</code></pre>
        </div>
      </div>
    </section>
  {/if}

  <!-- Built-in iOS App Simulator -->
  {#if showSimulator}
    <section class="bk-panel lc-sim">
      <div class="lc-code-head">
        <div>
          <h2>iOS SDK Test Simulator</h2>
          <p class="lc-muted lc-small">Sends real requests through <code>/api/v1/live-chat/*</code> just like the Swift SDK.</p>
        </div>
        {#if simConversationId}
          <button type="button" class="btn btn--secondary btn--sm" on:click={resetSimulator}>New iOS session</button>
        {/if}
      </div>

      {#if simError}<p class="alert alert--error">{simError}</p>{/if}

      {#if !simConversationId}
        <form class="lc-sim-form" on:submit|preventDefault={startSimulatorSession}>
          <input class="input" bind:value={simKey} placeholder="SDK key (dlive_pk_…)" aria-label="SDK key" />
          <input class="input" bind:value={simName} placeholder="Customer name" aria-label="Customer name" />
          <input class="input" bind:value={simEmail} placeholder="Customer email" aria-label="Customer email" />
          <input class="input" bind:value={simDevice} placeholder="Device model" aria-label="Device model" />
          <button class="btn btn--sm" disabled={simConnecting}>{simConnecting ? 'Connecting…' : 'Start iOS Chat'}</button>
        </form>
      {:else}
        <div class="lc-sim-phone">
          <div class="lc-sim-messages">
            {#each simMessages as m (m.id)}
              <div class="lc-sim-bubble" class:me={m.senderRole === 'customer'} class:sys={m.senderRole === 'system'}>
                <span class="lc-sim-meta">{m.senderName} · {shortTime(m.createdAt)}</span>
                <p>{m.body}</p>
              </div>
            {/each}
            {#if simAgentTyping}
              <p class="lc-muted lc-small">Support is typing…</p>
            {/if}
          </div>
          <form class="lc-sim-send" on:submit|preventDefault={sendSimulatorMessage}>
            <input class="input" bind:value={simDraft} placeholder="Message as {simName} (iOS)…" />
            <button class="btn btn--sm" disabled={!simDraft.trim()}>Send</button>
          </form>
        </div>
      {/if}
    </section>
  {/if}

  <!-- Main Two-Pane Live Chat Inbox -->
  <section class="lc-workspace">
    <!-- Left Pane: Conversations List -->
    <aside class="lc-sidebar">
      <div class="lc-sidebar-top">
        <input class="input" type="search" bind:value={searchQuery} placeholder="Search name, email or message…" aria-label="Search conversations" />
        <div class="lc-filters" role="tablist" aria-label="Filter conversations">
          <button type="button" class:on={statusFilter === 'open'} on:click={() => (statusFilter = 'open')}>
            Open ({counts.open})
          </button>
          <button type="button" class:on={statusFilter === 'pending'} on:click={() => (statusFilter = 'pending')}>
            Waiting ({counts.pending})
          </button>
          <button type="button" class:on={statusFilter === 'resolved'} on:click={() => (statusFilter = 'resolved')}>
            Resolved ({counts.resolved})
          </button>
          <button type="button" class:on={statusFilter === 'all'} on:click={() => (statusFilter = 'all')}>
            All
          </button>
        </div>
      </div>

      <div class="lc-conv-list">
        {#if filteredConversations.length === 0}
          <div class="lc-empty-col">
            <p class="lc-muted">No conversations in this view.</p>
            {#if conversations.length === 0}
              <p class="lc-muted lc-small">Connect the iOS SDK or click <strong>Test as iOS App</strong> above to start a chat.</p>
            {/if}
          </div>
        {:else}
          {#each filteredConversations as conv (conv.id)}
            <button
              type="button"
              class="lc-conv-item"
              class:selected={selectedId === conv.id}
              on:click={() => selectConversation(conv.id)}
            >
              <div class="lc-avatar">{conv.customer.name.slice(0, 1).toUpperCase()}</div>
              <div class="lc-conv-body">
                <div class="lc-conv-row">
                  <strong class="lc-conv-name">{conv.customer.name}</strong>
                  <span class="lc-conv-time">{shortTime(conv.lastMessageAt)}</span>
                </div>
                <div class="lc-conv-row">
                  <span class="lc-conv-preview">{conv.lastMessagePreview || conv.subject || 'New conversation'}</span>
                  {#if conv.unreadForAgent > 0}
                    <span class="lc-badge">{conv.unreadForAgent}</span>
                  {/if}
                </div>
                <div class="lc-conv-tags">
                  <span class="lc-tag">{platformLabel(conv.customer.platform)}</span>
                  {#if conv.customer.deviceModel}<span class="lc-tag">{conv.customer.deviceModel}</span>{/if}
                  {#if conv.assignedAgent}<span class="lc-tag">{conv.assignedAgent.split('@')[0]}</span>{/if}
                </div>
              </div>
            </button>
          {/each}
        {/if}
      </div>
    </aside>

    <!-- Right Pane: Active Chat Thread -->
    <div class="lc-thread">
      {#if !selectedConversation}
        <div class="lc-empty-thread">
          <h3>Select a conversation</h3>
          <p class="lc-muted">Incoming messages from your iOS app appear here in real time.</p>
        </div>
      {:else}
        <header class="lc-thread-head">
          <div class="lc-customer-info">
            <div class="lc-customer-title">
              <h3>{selectedConversation.customer.name}</h3>
              <span class="bk-status {selectedConversation.status === 'resolved' ? 'completed' : selectedConversation.status === 'pending' ? 'pending' : 'active'}">
                {chatStatusLabel(selectedConversation.status)}
              </span>
            </div>
            <p class="lc-muted lc-small">
              {#if selectedConversation.customer.email}{selectedConversation.customer.email} · {/if}
              {platformLabel(selectedConversation.customer.platform)}
              {#if selectedConversation.customer.deviceModel} · {selectedConversation.customer.deviceModel}{/if}
              {#if selectedConversation.customer.osVersion} · {selectedConversation.customer.osVersion}{/if}
              {#if selectedConversation.customer.appVersion} · v{selectedConversation.customer.appVersion}{/if}
              {#if selectedConversation.customer.externalUserId} · ID <code>{selectedConversation.customer.externalUserId}</code>{/if}
            </p>
          </div>
          <div class="lc-thread-actions">
            <button type="button" class="btn btn--secondary btn--sm" on:click={toggleAssign}>
              {selectedConversation.assignedAgent === staffEmail ? 'Unassign' : 'Assign to me'}
            </button>
            {#if selectedConversation.status !== 'resolved'}
              <button type="button" class="btn btn--secondary btn--sm" on:click={() => updateStatus('pending')}>Waiting</button>
              <button type="button" class="btn btn--sm" on:click={() => updateStatus('resolved')}>Resolve</button>
            {:else}
              <button type="button" class="btn btn--secondary btn--sm" on:click={() => updateStatus('open')}>Reopen</button>
            {/if}
          </div>
        </header>

        <div class="lc-messages" bind:this={threadScrollEl}>
          {#if loadingThread}
            <p class="lc-muted lc-small">Loading messages…</p>
          {:else if messages.length === 0}
            <p class="lc-muted lc-small">No messages yet. Say hello to start the conversation.</p>
          {:else}
            {#each messages as msg (msg.id)}
              {#if msg.senderRole === 'system'}
                <div class="lc-sys-msg">{msg.body} · {shortTime(msg.createdAt)}</div>
              {:else}
                <div
                  class="lc-msg"
                  class:agent={msg.senderRole === 'agent'}
                  class:customer={msg.senderRole === 'customer'}
                  class:internal={Boolean(msg.internal)}
                >
                  <div class="lc-msg-meta">
                    <span>{msg.senderName}</span>
                    {#if msg.internal}<span class="lc-note-pill">Internal note</span>{/if}
                    <span>{shortTime(msg.createdAt)}</span>
                  </div>
                  <div class="lc-msg-bubble">{msg.body}</div>
                </div>
              {/if}
            {/each}
          {/if}
          {#if customerTyping}
            <div class="lc-typing">{selectedConversation.customer.name} is typing…</div>
          {/if}
        </div>

        <footer class="lc-composer">
          <div class="lc-composer-modes">
            <button type="button" class:on={!internalNote} on:click={() => (internalNote = false)}>Reply to customer</button>
            <button type="button" class:on={internalNote} on:click={() => (internalNote = true)}>Internal note</button>
            <div class="lc-quick-replies">
              {#each quickReplies as qr}
                <button type="button" class="lc-chip" on:click={() => (draft = qr)}>{qr.slice(0, 28)}…</button>
              {/each}
            </div>
          </div>
          <form class="lc-composer-form" on:submit|preventDefault={sendReply}>
            <textarea
              class="input lc-textarea"
              class:note-mode={internalNote}
              rows="2"
              bind:value={draft}
              on:input={onDraftInput}
              on:keydown={onComposerKeydown}
              placeholder={internalNote ? 'Write a private staff note (hidden from iOS user)…' : 'Write a reply… (Enter to send, Shift+Enter for new line)'}
            ></textarea>
            <button class="btn" disabled={sending || !draft.trim()}>
              {sending ? 'Sending…' : internalNote ? 'Add note' : 'Send'}
            </button>
          </form>
        </footer>
      {/if}
    </div>
  </section>
</div>

<style>
  .lc-root { display: grid; gap: 1.25rem; }
  .lc-muted { color: var(--ad-muted); margin: 0; }
  .lc-small { font-size: 0.8125rem; }

  .lc-stream-label { display: inline-flex; align-items: center; gap: 0.5rem; }
  .lc-dot { width: 0.625rem; height: 0.625rem; border-radius: 50%; background: #d97706; display: inline-block; }
  .lc-dot.live { background: #1f9d55; }

  .lc-toolbar { display: flex; justify-content: space-between; align-items: center; gap: 0.75rem; flex-wrap: wrap; }
  .lc-toolbar-left { display: flex; gap: 0.5rem; flex-wrap: wrap; }

  /* SDK & Keys Panel */
  .lc-sdk-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr); gap: 1.5rem; align-items: start; }
  .lc-key-form { display: flex; gap: 0.5rem; margin: 0.875rem 0; flex-wrap: wrap; }
  .lc-key-form .input { flex: 1 1 12rem; }
  .lc-secret-box { display: grid; gap: 0.4rem; margin: 0.75rem 0 1rem; padding: 0.875rem; border-radius: 12px; background: var(--ad-notice-bg); }
  .lc-key-actions { display: inline-flex; align-items: center; gap: 0.625rem; }
  .lc-link-btn { background: none; border: 0; padding: 0; font: inherit; font-size: 0.8125rem; font-weight: 600; color: #8e1c1c; text-decoration: underline; cursor: pointer; }
  .lc-code-head { display: flex; justify-content: space-between; align-items: center; gap: 0.75rem; margin-bottom: 0.5rem; }
  .lc-code-head h2 { margin: 0; }
  .lc-code { margin: 0.75rem 0 0; padding: 1rem; border-radius: 12px; background: #121417; color: #eef2f6; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.78rem; line-height: 1.5; overflow-x: auto; }

  /* Simulator */
  .lc-sim-form { display: grid; grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr)); gap: 0.5rem; margin-top: 0.75rem; }
  .lc-sim-phone { margin-top: 0.75rem; border: 1px solid var(--ad-border); border-radius: 16px; background: var(--ad-fill); padding: 0.875rem; display: grid; gap: 0.75rem; max-width: 28rem; }
  .lc-sim-messages { display: grid; gap: 0.5rem; max-height: 14rem; overflow-y: auto; }
  .lc-sim-bubble { background: #ffffff; border: 1px solid var(--ad-border); border-radius: 12px; padding: 0.5rem 0.75rem; max-width: 85%; }
  .lc-sim-bubble.me { justify-self: end; background: var(--ad-ink); color: #ffffff; border-color: var(--ad-ink); }
  .lc-sim-bubble.sys { justify-self: center; background: transparent; border: 0; color: var(--ad-muted); font-size: 0.75rem; }
  .lc-sim-bubble p { margin: 0.2rem 0 0; font-size: 0.875rem; }
  .lc-sim-meta { font-size: 0.7rem; opacity: 0.72; }
  .lc-sim-send { display: flex; gap: 0.5rem; }
  .lc-sim-send .input { flex: 1; background: #ffffff; }

  /* Main Inbox Split Layout */
  .lc-workspace {
    display: grid;
    grid-template-columns: 20rem minmax(0, 1fr);
    min-height: 36rem;
    max-height: 44rem;
    border-radius: var(--radius-xl);
    border: 1px solid var(--ad-border);
    background: #ffffff;
    overflow: hidden;
  }

  .lc-sidebar {
    display: flex;
    flex-direction: column;
    border-right: 1px solid var(--ad-border);
    min-height: 0;
    background: #fafbfc;
  }

  .lc-sidebar-top {
    padding: 0.875rem;
    display: grid;
    gap: 0.625rem;
    border-bottom: 1px solid var(--ad-border);
    background: #ffffff;
  }

  .lc-filters {
    display: flex;
    gap: 0.25rem;
    flex-wrap: wrap;
  }

  .lc-filters button {
    border: 1px solid transparent;
    background: var(--ad-fill);
    color: var(--ad-muted);
    font: inherit;
    font-size: 0.75rem;
    font-weight: 600;
    padding: 0.3rem 0.625rem;
    border-radius: 999px;
    cursor: pointer;
  }

  .lc-filters button.on {
    background: var(--ad-ink);
    color: #ffffff;
  }

  .lc-conv-list {
    flex: 1;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
  }

  .lc-empty-col { padding: 2rem 1rem; text-align: center; display: grid; gap: 0.5rem; }

  .lc-conv-item {
    display: grid;
    grid-template-columns: 2.25rem minmax(0, 1fr);
    gap: 0.75rem;
    align-items: start;
    width: 100%;
    text-align: left;
    padding: 0.875rem;
    border: 0;
    border-bottom: 1px solid var(--ad-line);
    background: transparent;
    font: inherit;
    cursor: pointer;
  }

  .lc-conv-item:hover { background: #f2f4f7; }
  .lc-conv-item.selected { background: #ffffff; box-shadow: inset 3px 0 0 var(--ad-ink); }

  .lc-avatar {
    width: 2.25rem;
    height: 2.25rem;
    border-radius: 50%;
    background: var(--ad-ink);
    color: #ffffff;
    font-size: 0.875rem;
    font-weight: 700;
    display: grid;
    place-items: center;
  }

  .lc-conv-body { min-width: 0; display: grid; gap: 0.25rem; }
  .lc-conv-row { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; }
  .lc-conv-name { font-size: 0.9rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .lc-conv-time { font-size: 0.72rem; color: var(--ad-muted); flex: none; }
  .lc-conv-preview { font-size: 0.8125rem; color: var(--ad-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .lc-badge { flex: none; min-width: 1.25rem; height: 1.25rem; padding: 0 0.35rem; border-radius: 999px; background: var(--ad-ink); color: #ffffff; font-size: 0.7rem; font-weight: 700; display: inline-grid; place-items: center; }
  .lc-conv-tags { display: flex; gap: 0.35rem; flex-wrap: wrap; margin-top: 0.1rem; }
  .lc-tag { font-size: 0.68rem; font-weight: 600; padding: 0.1rem 0.45rem; border-radius: 999px; background: var(--ad-fill); color: var(--ad-muted); }

  /* Thread Area */
  .lc-thread {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
  }

  .lc-empty-thread {
    flex: 1;
    display: grid;
    place-content: center;
    text-align: center;
    gap: 0.35rem;
    padding: 2rem;
  }
  .lc-empty-thread h3 { margin: 0; }

  .lc-thread-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 1rem;
    flex-wrap: wrap;
    padding: 1rem 1.25rem;
    border-bottom: 1px solid var(--ad-border);
    background: #ffffff;
  }

  .lc-customer-title { display: flex; align-items: center; gap: 0.6rem; }
  .lc-customer-title h3 { margin: 0; font-size: 1rem; }
  .lc-thread-actions { display: flex; gap: 0.5rem; flex-wrap: wrap; }

  .lc-messages {
    flex: 1;
    overflow-y: auto;
    padding: 1.25rem;
    display: flex;
    flex-direction: column;
    gap: 0.875rem;
    background: #fafbfc;
  }

  .lc-sys-msg {
    align-self: center;
    font-size: 0.75rem;
    color: var(--ad-muted);
    background: var(--ad-fill);
    padding: 0.25rem 0.75rem;
    border-radius: 999px;
  }

  .lc-msg {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    max-width: 78%;
  }

  .lc-msg.customer { align-self: flex-start; }
  .lc-msg.agent { align-self: flex-end; align-items: flex-end; }

  .lc-msg-meta {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    font-size: 0.72rem;
    color: var(--ad-muted);
  }

  .lc-msg-bubble {
    padding: 0.7rem 0.95rem;
    border-radius: 16px;
    font-size: 0.9375rem;
    line-height: 1.45;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  .lc-msg.customer .lc-msg-bubble {
    background: #ffffff;
    color: var(--ad-ink);
    border: 1px solid var(--ad-border);
    border-bottom-left-radius: 4px;
  }

  .lc-msg.agent .lc-msg-bubble {
    background: var(--ad-ink);
    color: #ffffff;
    border-bottom-right-radius: 4px;
  }

  .lc-msg.internal .lc-msg-bubble {
    background: var(--ad-notice-bg);
    color: #3f331e;
    border: 1px dashed #c8a96b;
  }

  .lc-note-pill {
    padding: 0.05rem 0.45rem;
    border-radius: 999px;
    background: var(--ad-notice-bg);
    color: #5b4a2c;
    font-weight: 600;
  }

  .lc-typing {
    align-self: flex-start;
    font-size: 0.8125rem;
    color: var(--ad-muted);
    font-style: italic;
  }

  .lc-composer {
    padding: 0.875rem 1.25rem;
    border-top: 1px solid var(--ad-border);
    background: #ffffff;
    display: grid;
    gap: 0.625rem;
  }

  .lc-composer-modes {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    flex-wrap: wrap;
  }

  .lc-composer-modes > button {
    border: 0;
    background: var(--ad-fill);
    color: var(--ad-muted);
    font: inherit;
    font-size: 0.75rem;
    font-weight: 600;
    padding: 0.3rem 0.7rem;
    border-radius: 999px;
    cursor: pointer;
  }

  .lc-composer-modes > button.on {
    background: var(--ad-ink);
    color: #ffffff;
  }

  .lc-quick-replies {
    display: flex;
    gap: 0.35rem;
    flex-wrap: wrap;
    margin-left: auto;
  }

  .lc-chip {
    border: 1px solid var(--ad-border);
    background: #ffffff;
    color: var(--ad-muted);
    font: inherit;
    font-size: 0.72rem;
    padding: 0.22rem 0.55rem;
    border-radius: 999px;
    cursor: pointer;
  }
  .lc-chip:hover { color: var(--ad-ink); border-color: var(--ad-border-strong); }

  .lc-composer-form {
    display: flex;
    gap: 0.625rem;
    align-items: flex-end;
  }

  .lc-textarea {
    flex: 1;
    resize: vertical;
    min-height: 2.75rem;
    max-height: 9rem;
    font-family: inherit;
  }

  .lc-textarea.note-mode {
    background: var(--ad-notice-bg);
  }

  @media (max-width: 960px) {
    .lc-sdk-grid { grid-template-columns: 1fr; }
    .lc-workspace { grid-template-columns: 1fr; max-height: none; }
    .lc-sidebar { max-height: 18rem; border-right: 0; border-bottom: 1px solid var(--ad-border); }
    .lc-quick-replies { margin-left: 0; }
  }
</style>
