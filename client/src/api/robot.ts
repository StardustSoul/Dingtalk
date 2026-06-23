import axios from 'axios';
import type { Robot, CreateRobotForm, UpdateRobotForm } from '@/types/robot';

const http = axios.create({
  baseURL: '/api',
  timeout: 10000,
  headers: { 'Content-Type': 'application/json' },
});

/** 获取所有机器人 */
export function getRobots(): Promise<Robot[]> {
  return http.get('/robots').then((res) => res.data);
}

/** 获取单个机器人 */
export function getRobot(id: string): Promise<Robot> {
  return http.get(`/robots/${id}`).then((res) => res.data);
}

/** 创建机器人 */
export function createRobot(data: CreateRobotForm): Promise<Robot> {
  return http.post('/robots', data).then((res) => res.data);
}

/** 更新机器人 */
export function updateRobot(id: string, data: UpdateRobotForm): Promise<Robot> {
  return http.patch(`/robots/${id}`, data).then((res) => res.data);
}

/** 删除机器人 */
export function deleteRobot(id: string): Promise<{ message: string }> {
  return http.delete(`/robots/${id}`).then((res) => res.data);
}
