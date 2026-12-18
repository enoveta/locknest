import {AppRegistry} from 'react-native';
import {createRoot} from 'react-dom/client';
import App from '../App';
const appName = 'LockNest';

AppRegistry.registerComponent(appName, () => App);

const root = document.getElementById('root');

if (!root) {
  throw new Error('LockNest web root element was not found.');
}

createRoot(root).render((AppRegistry as unknown as {getApplication: (name: string) => {element: React.ReactElement}}).getApplication(appName).element);
