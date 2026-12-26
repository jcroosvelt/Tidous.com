import 'reflect-metadata';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { createApp } from './app.js';
import { loadConfig } from './config/env.js';

const config = loadConfig();
const app = await createApp(config);
if (config.env !== 'production') {
  SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('Tidous API').setVersion('1').addBearerAuth().build()));
}
await app.listen(config.port, '0.0.0.0');
