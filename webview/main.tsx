import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { ExtensionMessageSchema, type WebviewMessage } from '../src/shared/protocol.js';
import './style.css';

declare function acquireVsCodeApi(): { postMessage(message: WebviewMessage): void };

const host = acquireVsCodeApi();

function App() {
  const [connected, setConnected] = useState(false);
  useEffect(() => {
    function receive(event: MessageEvent<unknown>) {
      if (!ExtensionMessageSchema.safeParse(event.data).success) return;
      setConnected(true);
      host.postMessage({ type: 'connected', version: 1 });
    }
    window.addEventListener('message', receive);
    host.postMessage({ type: 'ready', version: 1 });
    return () => window.removeEventListener('message', receive);
  }, []);

  return (
    <main>
      <h1>Monoflow</h1>
      <p role="status">{connected ? 'Connected to the extension host' : 'Connecting…'}</p>
    </main>
  );
}

render(<App />, document.getElementById('app')!);
