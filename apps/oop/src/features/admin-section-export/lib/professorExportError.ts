export class ProfessorExportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProfessorExportError';
  }
}
