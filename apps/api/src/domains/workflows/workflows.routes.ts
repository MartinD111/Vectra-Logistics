import { Router } from 'express';
import { authenticateToken } from '../../core/auth/middleware';
import { requireCapability } from '../../core/capabilities';
import { asyncHandler } from '../../core/errors/asyncHandler';
import { requireRequestContext } from '../../core/auth/request-context';
import { workflowProgramService } from './workflows.program.service';
import { workflowsService } from './workflows.service';
import {
  createWorkflow,
  getWorkflow,
  getWorkflowRun,
  listWorkflows,
  publishWorkflow,
  runWorkflowManually,
  updateWorkflow,
} from './workflows.controller';

const router = Router();
router.use(authenticateToken);

router.get('/', listWorkflows);
router.post('/', requireCapability('workflow.build'), createWorkflow);
router.get('/:id', getWorkflow);
router.put('/:id', requireCapability('workflow.build'), updateWorkflow);
router.post('/:id/publish', requireCapability('workflow.build'), publishWorkflow);
router.post('/:id/pause', requireCapability('workflow.build'), asyncHandler(async (req, res) => {
  res.json({ workflow: await workflowsService.pause(requireRequestContext(req), req.params.id) });
}));
router.get('/:id/runs', asyncHandler(async (req, res) => {
  res.json({ runs: await workflowsService.history(requireRequestContext(req), req.params.id) });
}));
router.post('/:id/program-runs', requireCapability('workflow.run'), asyncHandler(async (req, res) => {
  res.status(201).json(await workflowProgramService.start(requireRequestContext(req), req.params.id, req.body));
}));
router.get('/:id/runs/:runId/program', asyncHandler(async (req, res) => {
  res.json(await workflowProgramService.get(requireRequestContext(req), req.params.id, req.params.runId));
}));
router.post('/:id/runs/:runId/program/complete', requireCapability('workflow.run'), asyncHandler(async (req, res) => {
  res.json(await workflowProgramService.complete(requireRequestContext(req), req.params.id, req.params.runId, req.body));
}));
router.post('/:id/manual-runs', requireCapability('workflow.run'), runWorkflowManually);
router.get('/:id/runs/:runId', getWorkflowRun);

export default router;
