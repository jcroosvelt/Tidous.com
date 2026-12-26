import { createRequire } from 'node:module';
import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { open, type CountryResponse, type Reader } from 'maxmind';
import { CONFIG, type Config } from '../../config/env.js';

export const currencyFor = (country: string | null): 'HTG' | 'USD' => (country === 'HT' ? 'HTG' : 'USD');

/** Pays estimé à partir de l'adresse IP, avec une base locale (aucune IP envoyée à un tiers). */
@Injectable()
export class GeoService implements OnModuleInit {
  private reader: Reader<CountryResponse>;

  constructor(@Inject(CONFIG) private readonly config: Config) {}

  async onModuleInit() {
    const path = createRequire(import.meta.url).resolve('@ip-location-db/geo-whois-asn-country-mmdb/geo-whois-asn-country.mmdb');
    this.reader = await open<CountryResponse>(path);
  }

  country(ip: string): string | null {
    if (this.config.geoOverride) return this.config.geoOverride;
    const record = this.reader.get(ip.replace(/^::ffff:/, '')) as { country_code?: string; country?: { iso_code?: string } } | null;
    return record?.country?.iso_code ?? record?.country_code ?? null;
  }
}
