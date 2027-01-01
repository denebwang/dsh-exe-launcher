window.__ModuleLoader__.load({
  id: '@denebwang/dsh-exe-launcher',
  factory() {
    const NS = 'denebwangExeLauncher';
    const dictionaries = {
      zh: {
        confirm: '链接没有显示匹配的程序名。确认运行以下程序吗？',
        unavailable: '未启动程序。请检查文件是否存在、是否有访问权限，以及 DSH 能否在本机打开文件。',
        failed: '无法确认程序已交给 Windows。请检查文件路径和权限，并确认程序是否已启动。',
      },
      en: {
        confirm: 'The link does not show a matching executable name. Run this program?',
        unavailable: 'Not launched. Check the file, its permissions and whether DSH can open local files.',
        failed: 'Could not confirm handoff to Windows. Check the path, permissions and whether the program started.',
      },
    };

    // fileAddressFor resolves relative paths before navigation. Reject query
    // strings (especially ?host=...), UNC/device paths and encoded separators.
    function parse(address) {
      if (typeof address !== 'string' || !/\.exe$/i.test(address)) return;
      const match = /^dsh-resource:\/\/file\/session\/([^/?#]+)\/([^?#]+)$/.exec(address);
      if (!match) return;
      try {
        const session = decodeURIComponent(match[1]);
        const [drive, ...parts] = match[2].split('/').map(decodeURIComponent);
        if (!/^[a-z]:$/i.test(drive) || !parts.length) return;
        for (const part of parts) {
          if (!part || /[\\/:*?"<>|\x00-\x1f\u202a-\u202e\u2066-\u2069]|[. ]$/u.test(part)) return;
          if (/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part)) return;
        }
        const name = parts.at(-1);
        if (!/^.+\.exe$/i.test(name)) return;
        return { session, path: [drive, ...parts].join('\\'), name };
      } catch { /* malformed percent escape: leave it to DSH */ }
    }

    function source(event, tree, file) {
      const target = event.target;
      if (tree) {
        const row = target?.closest?.('[data-files-entry="file"][data-files-path] > div > button')
          ?.closest('[data-files-path]');
        if (row) return row.getAttribute('data-files-path');
      } else if (target?.closest?.('[data-chat-flow]')) {
        const link = target.closest('button[title]');
        const title = link?.title.replaceAll('/', '\\').replace(/^(?:\.\\)+/, '').toLowerCase();
        if (!title || !(file.path.toLowerCase() === title || file.path.toLowerCase().endsWith('\\' + title))) return;
        return link.innerText?.trim() ?? '';
      }
    }

    function install(ctx, readSource = source) {
      const sidebar = ctx.sidebarRight;
      const lifetime = new AbortController();
      const { signal } = lifetime;
      const pending = new Set();
      const handled = new WeakSet();
      const t = ctx.locale.bind(NS);
      const current = () => sidebar.mounted.getSnapshot();

      async function launch(file) {
        const { path, session } = file;
        const key = path.toLowerCase();
        if (pending.has(key)) return;
        pending.add(key);
        let failure = 'unavailable';
        try {
          const [desktop, stat] = await Promise.all([
            ctx.remote.desktopFiles.canOpen(),
            ctx.remote.workspaceFiles.stat(session, { path }, signal),
          ]);
          if (signal.aborted || current() !== session) return;
          if (!desktop.ok || !desktop.value || !stat.ok ||
              stat.value.absolutePath.replaceAll('/', '\\').toLowerCase() !== key) throw Error('file unavailable');
          failure = 'failed';
          const result = await ctx.remote.desktopFiles.open({ path }, signal);
          if (!result.ok || !result.value.opened) throw Error('open failed');
        } catch {
          if (!signal.aborted && current() === session) window.alert(`${t(failure)}\n\n${path}`);
        } finally {
          pending.delete(key);
        }
      }

      function intercept(address, options, tree, session) {
        if (signal.aborted || options?.destination || options?.kind || options?.params?.line != null) return false;
        const file = parse(address);
        const event = window.event;
        if (!file || file.session !== current() || (tree && file.session !== session)) return false;
        // The Chromium event must still be dispatching. Never give later
        // sidebar actions a time window in which they can launch programs.
        if (event?.type !== 'click' || !event.isTrusted || event.button !== 0 || !(event.detail >= 1) ||
            event.altKey || event.ctrlKey || event.shiftKey || event.metaKey) return false;
        const label = readSource(event, tree, file)?.replaceAll('/', '\\').toLowerCase();
        if (label == null) return false;
        const samePath = label === file.path.toLowerCase();
        if (tree && !samePath) return false;
        if (event.detail > 1 || handled.has(event)) return true;
        handled.add(event);
        if (samePath || label === file.name.toLowerCase() || window.confirm(`${t('confirm')}\n\n${file.path}`)) void launch(file);
        return true;
      }

      // DSH 0.4 has no cancellable before-open event. Interpose only on the
      // current controller, not its prototype, and respect later wrappers.
      const undo = [];
      function dispose() {
        lifetime.abort();
        for (const restore of undo.splice(0).reverse()) restore();
      }
      try {
        for (const method of ['openResource', 'openResourceIn']) {
          const original = sidebar[method];
          if (typeof original !== 'function') continue;
          const previous = Object.getOwnPropertyDescriptor(sidebar, method);
          const tree = method === 'openResourceIn';
          function wrapper(...args) {
            const offset = tree ? 1 : 0;
            if (!intercept(args[offset], args[offset + 1], tree, args[0])) {
              return original.apply(this, args);
            }
          }
          Object.defineProperty(sidebar, method, { configurable: true, writable: true, value: wrapper });
          undo.push(() => {
            if (Object.getOwnPropertyDescriptor(sidebar, method)?.value !== wrapper) return;
            if (previous) Object.defineProperty(sidebar, method, previous);
            else delete sidebar[method];
          });
        }
      } catch (error) {
        dispose();
        throw error;
      }
      return dispose;
    }

    return {
      inject: ['locale', 'sidebarRight', 'remote', 'remote:desktopFiles', 'remote:workspaceFiles'],
      apply(ctx) {
        if (!/^Win/i.test(window.navigator.platform) ||
            !['127.0.0.1', 'localhost', '[::1]'].includes(window.location.hostname)) return;
        ctx.effect(() => ctx.locale.register(NS, dictionaries));
        ctx.effect(() => install(ctx));
      },
    };
  },
});
