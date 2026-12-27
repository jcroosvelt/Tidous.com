import { ArgumentMetadata, Injectable, PipeTransform } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { ValidateIf } from 'class-validator';
import { Problem } from './problem.js';

/** Retire les espaces au début et à la fin : une réponse faite d'espaces compte comme vide. */
export const Trim = () => Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value));

/** Le champ peut être absent, mais pas « null » : la valeur par défaut ou l'ancienne reste. */
export const Omittable = () => ValidateIf((_object, value) => value !== undefined);

/** La base refuse le caractère nul : on répond une erreur claire avant d'y arriver. */
@Injectable()
export class CleanInput implements PipeTransform {
  transform(value: unknown, { type }: ArgumentMetadata) {
    if (type === 'custom') return value;
    // Sans récursion : un corps très imbriqué ne doit pas faire déborder la pile.
    const todo: unknown[] = [value];
    while (todo.length) {
      const item = todo.pop();
      if (typeof item === 'string') {
        if (item.includes('\u0000')) throw new Problem(400, 'invalid_request', 'Un caractère non autorisé a été saisi.');
      } else if (item && typeof item === 'object') {
        for (const child of Object.values(item)) todo.push(child);
      }
    }
    return value;
  }
}
