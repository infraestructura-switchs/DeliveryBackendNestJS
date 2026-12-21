import { Injectable } from '@nestjs/common';
import { ReadDatabase } from '../database/read-database.js';
import { FEEDBACK_LIST } from './feedback.queries.js';

export type FeedbackRow = { id: number; user_name: string | null; user_mobile: string | null; rate: number | string; msg: string | null };

@Injectable()
export class FeedbackService {
  constructor(private readonly db: ReadDatabase) {}
  list() { return this.db.select<FeedbackRow>(FEEDBACK_LIST); }
}
