import { ArgumentsHost, Catch, ExceptionFilter, HttpException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { json, Request, Response } from 'express';
import { MobileModule } from './mobile.module.js';

@Catch()
class MobileErrorFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    const status = error instanceof HttpException ? error.getStatus() : 500;
    response.status(status).json({ statusCode: status, message:
      status >= 500 ? 'Servicio no disponible' :
      error instanceof HttpException ? error.message : 'Solicitud inválida' });
  }
}

async function main() {
  if (process.env.DELIVERY_MOBILE_LAB !== 'enabled') throw new Error('Laboratorio móvil deshabilitado');
  const app = await NestFactory.create<NestExpressApplication>(MobileModule, { bodyParser: false, logger: ['error', 'warn'] });
  app.disable('x-powered-by');
  app.getHttpAdapter().getInstance().set('json replacer', (_key: string, value: unknown) =>
    typeof value === 'bigint' ? value.toString() : value);
  const deliveryJson = json({ limit: '512kb' }), defaultJson = json({ limit: '16kb' });
  app.use((req: Request, res: Response, next: () => void) =>
    (req.method === 'POST' && /^\/api\/mobile\/v1\/rider\/orders\/\d+\/complete\/?$/.test(req.path)
      ? deliveryJson : defaultJson)(req,res,next));
  app.use((_req: Request, res: Response, next: () => void) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.useGlobalFilters(new MobileErrorFilter());
  await app.listen(3000, '0.0.0.0');
}
void main();
