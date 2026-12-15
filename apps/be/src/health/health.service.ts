import {
  Injectable,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';

@Injectable()
export class HealthService implements OnApplicationBootstrap, OnModuleDestroy {
  private ready = false;

  onApplicationBootstrap() {
    this.ready = true;
  }

  onModuleDestroy() {
    this.ready = false;
  }

  isReady() {
    return this.ready;
  }
}
