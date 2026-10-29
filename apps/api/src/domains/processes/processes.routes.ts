import { Router } from 'express';
import { authenticateToken } from '../../core/auth/middleware';
import { requireCapability } from '../../core/capabilities';
import { listProcesses, createProcess, getProcess, discussProcess, acceptProcess, listProcessRuns, runProcess } from './processes.controller';

const router = Router();
router.use(authenticateToken);
router.get('/', listProcesses);
router.post('/', requireCapability('workflow.build'), createProcess);
router.get('/:id', getProcess);
router.post('/:id/discuss', requireCapability('workflow.build'), discussProcess);
router.post('/:id/accept', requireCapability('workflow.build'), acceptProcess);
router.get('/:id/runs', listProcessRuns);
router.post('/:id/runs', requireCapability('workflow.run'), runProcess);
export default router;
