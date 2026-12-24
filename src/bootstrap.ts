import 'reflect-metadata'
import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, INestApplication, ValidationPipe } from '@nestjs/common'
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger'
import type { Request, Response, NextFunction } from 'express'
import { correlateRequest, recordHttpFailure } from './observability/request-observability.js'

@Catch()
class SafeExceptionFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const status = error instanceof HttpException ? error.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR
    const response = host.switchToHttp().getResponse<Response>()
    recordHttpFailure(status)
    const messages: Record<number, string> = { 400: 'Solicitud inválida', 401: 'Sesión o credenciales inválidas',
      403: 'Acceso denegado', 404: 'Recurso no encontrado', 409: 'Conflicto de estado', 429: 'Intenta de nuevo más tarde', 503: 'Servicio no disponible' }
    response.status(status).json({ statusCode: status, message: messages[status] ?? 'Error interno' })
  }
}

export function configureApp(app: INestApplication) {
  app.use(correlateRequest)
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('X-Frame-Options', 'DENY')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'")
    next()
  })
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: false }))
  app.useGlobalFilters(new SafeExceptionFilter())
  const document = SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('Delivery Admin').setVersion('0.1.0')
    .addCookieAuth('delivery_session', { type: 'apiKey', in: 'cookie' }).build())
  app.getHttpAdapter().get('/api/openapi.json', (_req: Request, res: Response) => res.json(document))
}
