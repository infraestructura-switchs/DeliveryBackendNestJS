import { Module } from '@nestjs/common'
import { AuthModule } from '../auth/auth.module.js'
import { SystemMediaController } from './system-media.controller.js'
import { SystemMediaService } from './system-media.service.js'

@Module({ imports:[AuthModule], controllers:[SystemMediaController], providers: [SystemMediaService], exports: [SystemMediaService] })
export class SystemMediaModule {}
