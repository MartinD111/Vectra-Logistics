import { Response } from 'express';
import { db } from '../config/db';
import { AuthRequest } from '../middleware/authMiddleware';

// Get all documents for user's company, with filters
export const getDocuments = async (req: AuthRequest, res: Response) => {
  try {
    const companyId = req.user?.company_id;
    if (!companyId) return res.status(403).json({ error: 'No company associated' });
    const { from, to, license_plate, doc_type } = req.query;

    let query = `
      SELECT d.*, v.license_plate,
             NULLIF(TRIM(COALESCE(dr.first_name, '') || ' ' || COALESCE(dr.last_name, '')), '') AS driver_name
      FROM documents d
      LEFT JOIN vehicles v ON d.subject = 'vehicle' AND d.subject_id = v.id AND v.company_id = d.company_id
      LEFT JOIN drivers dr ON d.subject = 'driver' AND d.subject_id = dr.id AND dr.company_id = d.company_id
      WHERE d.company_id = $1
    `;
    const params: unknown[] = [companyId];
    let idx = 2;

    if (typeof from === 'string' && from.trim()) {
      query += ` AND d.created_at >= $${idx++}`;
      params.push(from.trim());
    }
    if (typeof to === 'string' && to.trim()) {
      query += ` AND d.created_at <= $${idx++}`;
      params.push(to.trim());
    }
    if (typeof license_plate === 'string' && license_plate.trim()) {
      query += ` AND v.license_plate ILIKE $${idx++}`;
      params.push(`%${license_plate.trim()}%`);
    }
    if (typeof doc_type === 'string' && doc_type.trim()) {
      query += ` AND d.document_type = $${idx++}`;
      params.push(doc_type.trim());
    }

    query += ` ORDER BY d.created_at DESC`;

    const result = await db.query(query, params);
    res.status(200).json(result.rows);
  } catch (error) {
    console.error('Get documents error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

// Upload a company document (PDF or image for registration/verification)
export const uploadCompanyDocument = async (req: AuthRequest, res: Response) => {
  try {
    const companyId = req.user?.company_id;
    const userId = req.user?.id;
    if (!companyId) return res.status(403).json({ error: 'No company associated' });

    const { document_type } = req.body;
    const file = (req as any).file;

    if (!file) return res.status(400).json({ error: 'No file uploaded' });

    const fileUrl = `/uploads/${file.filename}`;

    const result = await db.query(
      `INSERT INTO company_documents (company_id, document_type, file_url, uploaded_by)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [companyId, document_type || 'registration', fileUrl, userId]
    );

    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error('Upload document error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

// Get company verification documents
export const getCompanyDocuments = async (req: AuthRequest, res: Response) => {
  try {
    const companyId = req.user?.company_id;
    if (!companyId) return res.status(403).json({ error: 'No company associated' });

    const result = await db.query(
      `SELECT * FROM company_documents WHERE company_id = $1 ORDER BY created_at DESC`,
      [companyId]
    );
    res.status(200).json(result.rows);
  } catch (error) {
    console.error('Get company documents error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};
