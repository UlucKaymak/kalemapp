import { describe, expect, it } from 'vitest';
import {
  classifyVaultFile,
  formatFileSize,
  getFileExtension,
} from '@shared/fileKinds';

describe('Vault file classification', () => {
  it('classifies text, pdf, media, and external files accurately', () => {
    expect(classifyVaultFile('notes.txt')).toBe('text');
    expect(classifyVaultFile('config.yaml')).toBe('text');
    expect(classifyVaultFile('data.json')).toBe('text');
    expect(classifyVaultFile('script.ts')).toBe('text');
    expect(classifyVaultFile('README')).toBe('text');
    expect(classifyVaultFile('manual.pdf')).toBe('pdf');
    expect(classifyVaultFile('photo.PNG')).toBe('image');
    expect(classifyVaultFile('clip.mp4')).toBe('video');
    expect(classifyVaultFile('voice.m4a')).toBe('audio');
    expect(classifyVaultFile('report.docx')).toBe('external');
    expect(classifyVaultFile('archive.zip')).toBe('external');
  });

  it('extracts file extensions and formats sizes cleanly', () => {
    expect(getFileExtension('folder/doc.PDF')).toBe('pdf');
    expect(getFileExtension('README')).toBe('');
    expect(formatFileSize(512)).toBe('512 B');
    expect(formatFileSize(2048)).toBe('2.0 KB');
  });
});
