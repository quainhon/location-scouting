import { Workspace } from './Workspace';
import { Directory } from './components/Directory';

export function App() {
  if (/^\/contacts(\/|$)/.test(window.location.pathname)) return <Directory />;
  return <Workspace />;
}

export default App;
