<template>
  <div>
    <el-table :data="robots" stripe style="width: 100%" v-loading="loading">
      <el-table-column prop="name" label="机器人名称" min-width="150" />
      <el-table-column prop="webhookUrl" label="Webhook 地址" min-width="280" show-overflow-tooltip />
      <el-table-column prop="keyword" label="关键词" width="100">
        <template #default="{ row }">
          <el-tag v-if="row.keyword" size="small">{{ row.keyword }}</el-tag>
          <span v-else class="text-gray">—</span>
        </template>
      </el-table-column>
      <el-table-column prop="enabled" label="状态" width="80">
        <template #default="{ row }">
          <el-tag :type="row.enabled ? 'success' : 'info'" size="small">
            {{ row.enabled ? '启用' : '停用' }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="createdAt" label="创建时间" width="180">
        <template #default="{ row }">
          {{ formatDate(row.createdAt) }}
        </template>
      </el-table-column>
      <el-table-column label="操作" width="180" fixed="right">
        <template #default="{ row }">
          <el-button type="primary" link size="small" @click="$emit('edit', row)">
            编辑
          </el-button>
          <el-button type="danger" link size="small" @click="handleDelete(row)">
            删除
          </el-button>
        </template>
      </el-table-column>
    </el-table>

    <!-- 空状态 -->
    <el-empty v-if="!loading && robots.length === 0" description="暂无机器人，点击上方按钮创建" />
  </div>
</template>

<script setup lang="ts">
import type { Robot } from '@/types/robot';
import { ElMessageBox, ElMessage } from 'element-plus';

defineProps<{
  robots: Robot[];
  loading: boolean;
}>();

const emit = defineEmits<{
  edit: [robot: Robot];
  delete: [id: string];
}>();

function formatDate(dateStr: string): string {
  if (!dateStr) return '—';
  return new Date(dateStr).toLocaleString('zh-CN');
}

async function handleDelete(robot: Robot) {
  try {
    await ElMessageBox.confirm(
      `确定要删除机器人「${robot.name}」吗？删除后不可恢复。`,
      '删除确认',
      {
        confirmButtonText: '确定删除',
        cancelButtonText: '取消',
        type: 'warning',
      },
    );
    if (robot._id) {
      emit('delete', robot._id);
      ElMessage.success('删除成功');
    }
  } catch {
    // 用户取消
  }
}
</script>

<style scoped>
.text-gray {
  color: #bbb;
}
</style>
