import express from "express";
import {
  clearTrash,
  createRecurringTask,
  createTask,
  deletePermanentTask,
  deleteRecurringTask,
  deleteTask,
  getAllTasks,
  getCalendarTasks,
  getTrashTasks,
  restoreTask,
  toggleTaskStatus,
  updateRecurringTask,
  updateTask,
  getUserQuota,
} from "../controllers/tasksControllers.js";
import verifyToken from "../middleware/authMiddleware.js";

const router = express.Router();

router.use(verifyToken);

router.get("/", getAllTasks);
router.get('/calendar', getCalendarTasks);
router.post("/", createTask);
router.post("/recurring", createRecurringTask);
router.put("/:id/recurring", updateRecurringTask);
router.delete("/:id/recurring", deleteRecurringTask);
router.put("/:id", updateTask);
router.patch("/:id/toggle", toggleTaskStatus);
router.get("/trash/all", getTrashTasks);
router.delete("/trash/clear", clearTrash);
router.patch("/:id/restore", restoreTask);
router.delete("/:id/permanent", deletePermanentTask);
router.delete("/:id", deleteTask);

router.get("/quota/:userId", getUserQuota);

export default router;