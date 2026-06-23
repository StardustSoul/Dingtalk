<template>
  <div class="app-container">
    <el-container>
      <el-header class="app-header">
        <h1>🤖 钉钉机器人管理</h1>
      </el-header>
      <el-main>
        <div class="toolbar">
          <el-button type="primary" @click="openCreate">
            <el-icon style="margin-right: 4px"><Plus /></el-icon>
            创建机器人
          </el-button>
        </div>

        <RobotList
          :robots="robots"
          :loading="loading"
          @edit="openEdit"
          @delete="handleDelete"
        />

        <RobotForm
          v-model:visible="formVisible"
          :robot="editingRobot"
          @submit="handleSubmit"
        />
      </el-main>
    </el-container>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { ElMessage } from 'element-plus';
import { Plus } from '@element-plus/icons-vue';
import RobotList from './components/RobotList.vue';
import RobotForm from './components/RobotForm.vue';
import { getRobots, createRobot, updateRobot, deleteRobot } from './api/robot';
import type { Robot, CreateRobotForm } from './types/robot';

const robots = ref<Robot[]>([]);
const loading = ref(false);
const formVisible = ref(false);
const editingRobot = ref<Robot | null>(null);

/** 加载机器人列表 */
async function fetchRobots() {
  loading.value = true;
  try {
    robots.value = await getRobots();
  } catch (err: any) {
    ElMessage.error('加载列表失败: ' + (err.message || '未知错误'));
  } finally {
    loading.value = false;
  }
}

/** 打开创建对话框 */
function openCreate() {
  editingRobot.value = null;
  formVisible.value = true;
}

/** 打开编辑对话框 */
function openEdit(robot: Robot) {
  editingRobot.value = robot;
  formVisible.value = true;
}

/** 处理表单提交 */
async function handleSubmit(data: CreateRobotForm, id?: string) {
  try {
    if (id) {
      await updateRobot(id, data);
      ElMessage.success('更新成功');
    } else {
      await createRobot(data);
      ElMessage.success('创建成功');
    }
    await fetchRobots();
  } catch (err: any) {
    const msg = err?.response?.data?.message || err.message || '操作失败';
    ElMessage.error(msg);
  }
}

/** 处理删除 */
async function handleDelete(id: string) {
  try {
    await deleteRobot(id);
    await fetchRobots();
  } catch (err: any) {
    ElMessage.error('删除失败: ' + (err.message || '未知错误'));
  }
}

onMounted(() => {
  fetchRobots();
});
</script>

<style>
body {
  margin: 0;
  font-family: 'PingFang SC', 'Microsoft YaHei', sans-serif;
  background: #f5f7fa;
}
.app-header {
  background: #fff;
  border-bottom: 1px solid #e4e7ed;
  display: flex;
  align-items: center;
  padding: 0 24px;
}
.app-header h1 {
  font-size: 20px;
  color: #303133;
  margin: 0;
}
.toolbar {
  margin-bottom: 16px;
}
</style>
