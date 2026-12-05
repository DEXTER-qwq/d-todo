import { app } from 'electron';
import { join } from 'node:path';
import { startApp } from './start-app';

// Keep the userData directory pinned to the bundle ID across dev and packaged builds.
app.setPath('userData', join(app.getPath('appData'), 'com.dexter.todo'));

startApp();
