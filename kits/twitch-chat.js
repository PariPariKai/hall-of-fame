// Чат Twitch для игр и оверлеев: анонимно, только чтение, сам переподключается.
//   const chat = TwitchChat.connect('канал', { onMessage(m), onBan(login), onStatus('online' | 'wait') });
//   m = { login, nick, color, boss, text, tags }; boss — стример или модератор; text — без смайликов Twitch, если передать { emotes: false }
//   chat.close()
(function () {
  'use strict';

  function withoutEmotes(text, tag) {   // позиции смайликов Twitch считает в символах, а не в единицах UTF-16
    const chars = Array.from(text);
    String(tag || '').split('/').filter(Boolean).forEach(part => (part.split(':')[1] || '').split(',').forEach(r => {
      const [a, b] = r.split('-').map(Number);
      for (let i = a; i <= b && i < chars.length; i++) chars[i] = ' ';
    }));
    return chars.join('').trim();
  }

  function connect(channel, { onMessage = () => {}, onBan = () => {}, onStatus = () => {}, emotes = true } = {}) {
    let ws = null, delay = 1000, timer = 0, closed = false;
    const open = () => {
      onStatus('wait');
      ws = new WebSocket('wss://irc-ws.chat.twitch.tv:443');
      ws.onopen = () => {
        ws.send('CAP REQ :twitch.tv/tags twitch.tv/commands');
        ws.send('NICK justinfan' + Math.floor(10000 + Math.random() * 80000));
        ws.send('JOIN #' + String(channel).toLowerCase());
      };
      ws.onmessage = ev => ev.data.split('\r\n').forEach(line => { if (line) read(line); });
      ws.onclose = () => { if (closed) return; onStatus('wait'); timer = setTimeout(open, delay); delay = Math.min(delay * 2, 30000); };
      ws.onerror = () => { try { ws.close(); } catch (e) { /* закроется сам */ } };
    };
    const read = line => {
      if (line.startsWith('PING')) { ws.send('PONG :tmi.twitch.tv'); return; }
      let tags = {}, rest = line, prefix = '';
      if (rest[0] === '@') { const sp = rest.indexOf(' '); tags = hof.ircTags(rest.slice(1, sp)); rest = rest.slice(sp + 1); }
      if (rest[0] === ':') { const sp = rest.indexOf(' '); prefix = rest.slice(1, sp); rest = rest.slice(sp + 1); }
      const cmd = rest.split(' ', 1)[0], at = rest.indexOf(' :');
      const text = at < 0 ? '' : rest.slice(at + 2).replace(/^\u0001ACTION (.*)\u0001$/, '$1');
      if (cmd === '001') { delay = 1000; onStatus('online'); return; }
      if (cmd === 'RECONNECT') { try { ws.close(); } catch (e) { /* переподключимся */ } return; }
      if (cmd === 'CLEARCHAT' && text) { onBan(text.trim().toLowerCase()); return; }
      if (cmd !== 'PRIVMSG') return;
      const login = prefix.split('!')[0].toLowerCase();
      const boss = tags.mod === '1' || /(^|,)(broadcaster|moderator|lead_moderator)\//.test(tags.badges || '');
      onMessage({ login, boss, nick: tags['display-name'] || login, color: hof.nickColor(tags.color, login, 0.68), text: emotes ? text : withoutEmotes(text, tags.emotes), tags });
    };
    open();
    return { close() { closed = true; clearTimeout(timer); try { ws.close(); } catch (e) { /* уже закрыт */ } } };
  }

  window.TwitchChat = { connect };
})();
