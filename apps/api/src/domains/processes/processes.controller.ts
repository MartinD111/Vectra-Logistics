import { asyncHandler } from '../../core/errors/asyncHandler';
import { requireRequestContext } from '../../core/auth/request-context';
import { processesService as service } from './processes.service';
import { proposalIssues } from './processes.contract';

export const listProcesses = asyncHandler(async (req, res) => { res.json({ processes: await service.list(requireRequestContext(req)) }); });
export const createProcess = asyncHandler(async (req, res) => { res.status(201).json({ process: await service.create(requireRequestContext(req)) }); });
export const getProcess = asyncHandler(async (req, res) => {
  const process = await service.get(requireRequestContext(req), req.params.id);
  res.json({ process, issues: process.proposal ? proposalIssues(process.proposal) : [] });
});
export const discussProcess = asyncHandler(async (req, res) => { res.json(await service.turn(requireRequestContext(req), req.params.id, req.body)); });
export const acceptProcess = asyncHandler(async (req, res) => { res.json({ process: await service.accept(requireRequestContext(req), req.params.id, req.body) }); });
export const listProcessRuns = asyncHandler(async (req, res) => { res.json({ runs: await service.runs(requireRequestContext(req), req.params.id) }); });
export const runProcess = asyncHandler(async (req, res) => { res.json({ run: await service.run(requireRequestContext(req), req.params.id, req.body) }); });
