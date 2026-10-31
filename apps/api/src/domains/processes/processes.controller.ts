import { asyncHandler } from '../../core/errors/asyncHandler';
import { requireRequestContext } from '../../core/auth/request-context';
import { processesService as service } from './processes.service';
import { proposalIssues } from './processes.contract';
import { processSourcesService as sources } from './processes.sources';
import { processAssetsService as assets } from './processes.assets';
import { ownedProcess } from './processes.sources';
import { processSourceAdapters } from './processes.intake';
import {processAutomationService as automation} from './processes.automation';
import {processTemplatesService as templates} from './processes.templates';
import {processArtifactsService as artifacts} from './processes.artifacts';
import {processCapabilityInventory} from './processes.capabilities';

export const listProcesses = asyncHandler(async (req, res) => { res.json({ processes: await service.list(requireRequestContext(req)) }); });
export const createProcess = asyncHandler(async (req, res) => { res.status(201).json({ process: await service.create(requireRequestContext(req)) }); });
export const getProcess = asyncHandler(async (req, res) => {
  const process = await service.get(requireRequestContext(req), req.params.id);
  res.json({ process, issues: await service.readiness(requireRequestContext(req),req.params.id,process.proposal??undefined) });
});
export const discussProcess = asyncHandler(async (req, res) => { res.json(await service.turn(requireRequestContext(req), req.params.id, req.body)); });
export const acceptProcess = asyncHandler(async (req, res) => { res.json({ process: await service.accept(requireRequestContext(req), req.params.id, req.body) }); });
export const listProcessRuns = asyncHandler(async (req, res) => { res.json({ runs: await service.runs(requireRequestContext(req), req.params.id) }); });
export const runProcess = asyncHandler(async (req, res) => { res.json({ run: await service.run(requireRequestContext(req), req.params.id, req.body) }); });
export const getProcessSetup = asyncHandler(async (req, res) => { res.json(await sources.setup(requireRequestContext(req),req.params.id)); });
export const saveProcessMapping = asyncHandler(async (req, res) => { res.status(201).json({ mapping: await sources.mapping(requireRequestContext(req),req.params.id,req.body) }); });
export const createProcessConnection = asyncHandler(async (req, res) => { res.status(201).json({ connection: await sources.connection(requireRequestContext(req),req.params.id,req.body) }); });
export const createProcessBinding = asyncHandler(async (req, res) => { res.status(201).json({ binding: await sources.binding(requireRequestContext(req),req.params.id,req.body) }); });
export const saveProcessCatalog = asyncHandler(async (req, res) => { res.status(201).json({ catalog: await sources.catalog(requireRequestContext(req),req.params.id,req.body) }); });
export const checkProcessAssetOwner = asyncHandler(async (req, _res, next) => { await ownedProcess(requireRequestContext(req),req.params.id,true); next(); });
export const uploadProcessAssets = asyncHandler(async (req, res) => {
  const files = Array.isArray(req.files) ? req.files : [];
  res.status(201).json({assets:await assets.upload(requireRequestContext(req),req.params.id,files.map(file => ({name:file.originalname,bytes:file.buffer})))});
});
export const downloadProcessAsset = asyncHandler(async (req, res) => {
  const asset = await assets.download(requireRequestContext(req),req.params.id,req.params.assetId);
  res.set({'Content-Type':'application/octet-stream','X-Content-Type-Options':'nosniff','Cache-Control':'private, no-store',
    'Content-Disposition':`attachment; filename="download"; filename*=UTF-8''${encodeURIComponent(asset.name)}`});
  res.send(asset.original);
});
export const excerptProcessAsset = asyncHandler(async (req, res) => { res.json(await assets.excerpt(requireRequestContext(req),req.params.id,req.params.assetId)); });
export const previewProcessMapping = asyncHandler(async (req, res) => { res.json(await assets.preview(requireRequestContext(req),req.params.id,req.body)); });
export const probeProcessConnection = asyncHandler(async (req, res) => { res.json(await processSourceAdapters.probe(requireRequestContext(req),req.params.id,req.params.connectionId)); });
export const publishProcess = asyncHandler(async (req,res)=>{res.status(201).json({publication:await automation.publish(requireRequestContext(req),req.params.id,req.body)});});
export const pauseProcess = asyncHandler(async (req,res)=>{res.json({publication:await automation.pause(requireRequestContext(req),req.params.id,req.body)});});
export const getProcessAutomation = asyncHandler(async (req,res)=>{res.json(await automation.status(requireRequestContext(req),req.params.id));});
export const getProcessAutomationJob = asyncHandler(async (req,res)=>{res.json({job:await automation.job(requireRequestContext(req),req.params.id,req.params.jobId)});});
export const retryProcessAutomationJob = asyncHandler(async (req,res)=>{res.json({job:await automation.retry(requireRequestContext(req),req.params.id,req.params.jobId)});});
export const reviewProcessReceipt = asyncHandler(async (req,res)=>{await automation.review(requireRequestContext(req),req.params.id,req.params.receiptId,req.body);res.json({ok:true});});
export const inspectProcessTemplate=asyncHandler(async(req,res)=>{res.json(await templates.inspect(requireRequestContext(req),req.params.id,req.params.assetId));});
export const listProcessTemplateMaps=asyncHandler(async(req,res)=>{res.json({maps:await templates.list(requireRequestContext(req),req.params.id)});});
export const createProcessTemplateMap=asyncHandler(async(req,res)=>{res.status(201).json({map:await templates.create(requireRequestContext(req),req.params.id,req.body)});});
export const approveProcessTemplateMap=asyncHandler(async(req,res)=>{res.json({map:await templates.approve(requireRequestContext(req),req.params.id,req.params.mapId,req.body)});});
export const listProcessArtifacts=asyncHandler(async(req,res)=>{res.json({artifacts:await artifacts.list(requireRequestContext(req),req.params.id)});});
export const renderProcessArtifact=asyncHandler(async(req,res)=>{res.json({artifact:await artifacts.render(requireRequestContext(req),req.params.id,req.body)});});
export const getProcessCapabilities=asyncHandler(async(req,res)=>{res.json(await processCapabilityInventory(requireRequestContext(req),req.params.id));});
export const previewProcessTemplate=asyncHandler(async(req,res)=>{res.json({preview:await templates.preview(requireRequestContext(req),req.params.id,req.params.mapId,req.body)});});
export const getProcessReceipt=asyncHandler(async(req,res)=>{res.json({receipt:await automation.receipt(requireRequestContext(req),req.params.id,req.params.receiptId)});});
