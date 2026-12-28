import { IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';

export class ParseSampleRequestDto {
  @IsString({ message: 'Teks permintaan buyer harus berupa string.' })
  @IsNotEmpty({ message: 'Teks permintaan buyer tidak boleh kosong.' })
  @MinLength(10, {
    message: 'Teks permintaan minimal 10 karakter agar AI dapat mengekstrak informasi.',
  })
  @MaxLength(2000, {
    message: 'Teks permintaan maksimal 2000 karakter untuk mencegah penyalahgunaan token.',
  })
  rawText: string;
}

