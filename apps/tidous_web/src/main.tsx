import { render } from 'preact';
import { App } from './app';
import { showAppIcon } from './lib/app-icon';
import { startRouter } from './lib/router';
import { startSession } from './lib/session';
import './styles.css';

startRouter();
showAppIcon();
void startSession();
render(<App />, document.getElementById('app')!);
