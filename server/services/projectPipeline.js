const pause = (duration) => new Promise((resolve) => setTimeout(resolve, duration));

function plainPipeline(pipeline) {
  return pipeline?.toObject ? pipeline.toObject() : { ...(pipeline || {}) };
}

async function savePipelineState(project, eventHub, update) {
  project.pipeline = {
    ...plainPipeline(project.pipeline),
    ...update,
    updatedAt: new Date()
  };
  await project.save();
  eventHub.publish(String(project._id), {
    projectId: String(project._id),
    status: project.status,
    ...plainPipeline(project.pipeline)
  });
}

export function startProjectPipeline(projectId, { ProjectModel, eventHub }) {
  void (async () => {
    try {
      const project = await ProjectModel.findById(projectId);
      if (!project) return;

      await savePipelineState(project, eventHub, {
        phase: "checking",
        message: "Contribution details saved. Pip is checking the project summary.",
        completed: 1,
        total: 3
      });
      await pause(180);

      await savePipelineState(project, eventHub, {
        phase: "preparing",
        message: "Repository notes are ready. No source code was sent to an AI provider.",
        completed: 2,
        total: 3
      });
      await pause(180);

      project.status = "finalized";
      project.currentStep = 4;
      await savePipelineState(project, eventHub, {
        phase: "ready",
        message: "Project finalized and saved. CV and post drafting will be available in their upcoming phases.",
        completed: 3,
        total: 3
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unexpected finalization error";
      console.error("Project finalization failed:", message);
      try {
        const project = await ProjectModel.findById(projectId);
        if (!project) return;
        project.status = "failed";
        await savePipelineState(project, eventHub, {
          phase: "error",
          message: "Finalization failed. Check the project and try again.",
          completed: project.pipeline?.completed || 0,
          total: 3
        });
      } catch (saveError) {
        console.error(
          "Could not save finalization failure:",
          saveError instanceof Error ? saveError.message : "Unknown persistence error"
        );
      }
    }
  })();
}
