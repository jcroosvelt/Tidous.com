import { render } from 'preact';
import { App } from './app';
import { startRouter } from './lib/router';
import { startSession } from './lib/session';
import './styles.css';

startRouter();
void startSession();
render(<App />, document.getElementById('app')!);
