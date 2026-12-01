import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { authedUser, parse, requireAuth } from "../lib/http.js";
import { claimMission, listMissions } from "../services/missions.js";

export async function missionRoutes(app: FastifyInstance): Promise<void> {
  app.get("/v1/missions", { preHandler: requireAuth }, async (request, reply) => {
    const userId = authedUser(request);
    const missions = listMissions(userId);
    return reply.send({
      missions,
      claimable: missions.filter((mission) => mission.claimable).length
    });
  });

  app.post("/v1/missions/:id/claim", { preHandler: requireAuth }, async (request, reply) => {
    const userId = authedUser(request);
    const params = parse(z.object({ id: z.string().min(1).max(64) }), request.params);
    const mission = claimMission(userId, params.id);
    return reply.send({ mission });
  });
}
