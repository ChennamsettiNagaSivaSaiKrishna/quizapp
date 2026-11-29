// Subjects group quizzes.
import { Router } from 'express';
import { HttpError } from '../../lib/httpError.js';
import { isDuplicate } from '../../lib/sql.js';
import * as v from '../../lib/validate.js';

const missing = () => new HttpError(404, 'not_found', 'Subject not found');
const taken = () => new HttpError(409, 'duplicate', 'A subject with that name already exists');

export function subjectRoutes(db) {
  const router = Router();
  const read = (body) => ({
    name: v.text(body?.name, 'Name'),
    code: v.text(body?.code, 'Subject code', { max: 24, required: false })?.toUpperCase() ?? null,
  });

  router.get('/', async (req, res) => {
    const [items] = await db.query(
      `SELECT s.id, s.name, s.code, (SELECT COUNT(*) FROM tests t WHERE t.subject_id = s.id) AS quizzes
         FROM subjects s ORDER BY s.name`,
    );
    res.json({ items });
  });

  router.post('/', async (req, res) => {
    const subject = read(req.body);
    try {
      const [result] = await db.execute('INSERT INTO subjects (name, code) VALUES (?, ?)', [subject.name, subject.code]);
      res.status(201).json({ id: result.insertId, ...subject, quizzes: 0 });
    } catch (error) {
      throw isDuplicate(error) ? taken() : error;
    }
  });

  router.patch('/:id', async (req, res) => {
    const id = v.id(req.params.id);
    const subject = read(req.body);
    try {
      const [result] = await db.execute('UPDATE subjects SET name = ?, code = ? WHERE id = ?', [subject.name, subject.code, id]);
      if (!result.affectedRows) throw missing();
      res.json({ id, ...subject });
    } catch (error) {
      throw isDuplicate(error) ? taken() : error;
    }
  });

  router.delete('/:id', async (req, res) => {
    const id = v.id(req.params.id);
    const [[use]] = await db.execute('SELECT COUNT(*) AS quizzes FROM tests WHERE subject_id = ?', [id]);
    if (use.quizzes) throw new HttpError(409, 'in_use', `${use.quizzes} quiz(zes) use this subject. Move them first.`);
    const [result] = await db.execute('DELETE FROM subjects WHERE id = ?', [id]);
    if (!result.affectedRows) throw missing();
    res.status(204).end();
  });

  return router;
}
