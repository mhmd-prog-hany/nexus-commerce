import { Controller, Get, Query, UseGuards, Module } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '@/common/guards';
import { Public } from '@/common/decorators';
import { SearchService, SearchQueryDto } from './search.service';

@ApiTags('Search')
@UseGuards(JwtAuthGuard)
@Controller('search')
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Get()
  @Public()
  @ApiOperation({ summary: 'Full-text product search with filters' })
  search(@Query() query: SearchQueryDto) {
    return this.searchService.search(query);
  }

  @Get('suggestions')
  @Public()
  @ApiOperation({ summary: 'Autocomplete suggestions' })
  suggestions(@Query('q') q: string) {
    return this.searchService.getSuggestions(q);
  }

  @Get('filters')
  @Public()
  @ApiOperation({ summary: 'Available filter options for a category' })
  filters(@Query('categoryId') categoryId?: string) {
    return this.searchService.getAvailableFilters(categoryId);
  }
}

@Module({
  controllers: [SearchController],
  providers: [SearchService],
})
export class SearchModule {}
