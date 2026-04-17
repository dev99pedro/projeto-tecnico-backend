import { Controller, Get, Query } from '@nestjs/common';
import { SearchCepsDto } from './dto/search-ceps.dto';
import { CepsService } from './ceps.service';

@Controller('ceps')
export class CepsController {
  constructor(private readonly cepsService: CepsService) {}

  @Get()
  async findByRadiusAtRoot(@Query() query: SearchCepsDto) {
    return this.cepsService.findByRadius(query.cep, query.raioKm);
  }

  @Get('raio')
  async findByRadius(@Query() query: SearchCepsDto) {
    return this.cepsService.findByRadius(query.cep, query.raioKm);
  }
}

@Controller('api/ceps')
export class ApiCepsController {
  constructor(private readonly cepsService: CepsService) {}

  @Get('raio')
  async findByRadius(@Query() query: SearchCepsDto) {
    return this.cepsService.findByRadius(query.cep, query.raioKm);
  }
}
