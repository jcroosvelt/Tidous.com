import { Trim } from '../../common/input.js';
import { Equals, IsDateString, IsEmail, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';

export class RegisterDto {
  @IsEmail() @MaxLength(254) email: string;
  @IsString() @Length(10, 128) password: string;
  @Matches(/^[a-zA-Z0-9_]{3,30}$/) username: string;
  @Trim() @IsString() @Length(1, 60) displayName: string;
  /** AAAA-MM-JJ */
  @Matches(/^\d{4}-\d{2}-\d{2}$/) @IsDateString({ strict: true }) dateOfBirth: string;
  @Equals(true) acceptTerms: boolean;
  @Equals(true) acceptAdultContent: boolean;
}

export class LoginDto {
  @IsEmail() @MaxLength(254) email: string;
  @IsString() @Length(1, 128) password: string;
}

export class ConfirmDto {
  @IsString() @Length(1, 128) password: string;
}

export class RefreshDto {
  /** Mobile uniquement ; sur le Web le jeton est dans un cookie. */
  @IsOptional() @IsString() @MaxLength(200) refreshToken?: string;
}

export class EmailDto {
  @IsEmail() @MaxLength(254) email: string;
}

export class TokenDto {
  @IsString() @Length(20, 100) token: string;
}

export class ResetPasswordDto extends TokenDto {
  @IsString() @Length(10, 128) password: string;
}

export class GoogleDto {
  /** Jeton d'identité remis par Google. */
  @IsString() @Length(20, 4096) credential: string;
  /** Pour relier un compte qui existait déjà. */
  @IsOptional() @IsString() @Length(1, 128) password?: string;
  /** Pour créer le compte la première fois. */
  @IsOptional() @Matches(/^[a-zA-Z0-9_]{3,30}$/) username?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) @IsDateString({ strict: true }) dateOfBirth?: string;
  @IsOptional() @Equals(true) acceptTerms?: boolean;
  @IsOptional() @Equals(true) acceptAdultContent?: boolean;
}
