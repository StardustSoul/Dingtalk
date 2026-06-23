<template>
  <el-dialog
    :model-value="visible"
    :title="isEdit ? '编辑机器人' : '创建机器人'"
    width="560px"
    :close-on-click-modal="false"
    @update:model-value="$emit('update:visible', $event)"
  >
    <el-form
      ref="formRef"
      :model="form"
      :rules="rules"
      label-width="100px"
      @submit.prevent="handleSubmit"
    >
      <el-form-item label="机器人名称" prop="name">
        <el-input v-model="form.name" placeholder="请输入机器人名称" maxlength="50" />
      </el-form-item>

      <el-form-item label="Webhook 地址" prop="webhookUrl">
        <el-input
          v-model="form.webhookUrl"
          placeholder="https://oapi.dingtalk.com/robot/send?access_token=xxx"
        />
      </el-form-item>

      <el-form-item label="加签密钥" prop="secret">
        <el-input
          v-model="form.secret"
          placeholder="可选，用于签名验证"
          type="password"
          show-password
        />
      </el-form-item>

      <el-form-item label="关键词" prop="keyword">
        <el-input v-model="form.keyword" placeholder="可选，消息关键词过滤" maxlength="20" />
      </el-form-item>

      <el-form-item label="备注" prop="description">
        <el-input
          v-model="form.description"
          type="textarea"
          placeholder="可选，添加备注说明"
          :rows="3"
          maxlength="200"
        />
      </el-form-item>

      <el-form-item label="启用状态">
        <el-switch v-model="form.enabled" active-text="启用" inactive-text="停用" />
      </el-form-item>
    </el-form>

    <template #footer>
      <el-button @click="$emit('update:visible', false)">取消</el-button>
      <el-button type="primary" :loading="submitting" @click="handleSubmit">
        {{ isEdit ? '保存' : '创建' }}
      </el-button>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { ref, reactive, watch } from 'vue';
import type { FormInstance, FormRules } from 'element-plus';
import type { CreateRobotForm, Robot } from '@/types/robot';

const props = defineProps<{
  visible: boolean;
  robot?: Robot | null;
}>();

const emit = defineEmits<{
  'update:visible': [value: boolean];
  submit: [data: CreateRobotForm, id?: string];
}>();

const formRef = ref<FormInstance>();
const submitting = ref(false);

const isEdit = ref(false);

const form = reactive<CreateRobotForm>({
  name: '',
  webhookUrl: '',
  secret: '',
  keyword: '',
  enabled: true,
  description: '',
});

const rules: FormRules = {
  name: [
    { required: true, message: '请输入机器人名称', trigger: 'blur' },
    { min: 2, max: 50, message: '名称长度为 2-50 个字符', trigger: 'blur' },
  ],
  webhookUrl: [
    { required: true, message: '请输入 Webhook 地址', trigger: 'blur' },
    {
      pattern: /^https?:\/\/oapi\.dingtalk\.com\/robot\/send\?access_token=/,
      message: '请输入有效的钉钉 Webhook 地址',
      trigger: 'blur',
    },
  ],
};

// 编辑时回填表单
watch(
  () => props.visible,
  (val) => {
    if (val && props.robot) {
      isEdit.value = true;
      form.name = props.robot.name;
      form.webhookUrl = props.robot.webhookUrl;
      form.secret = props.robot.secret || '';
      form.keyword = props.robot.keyword || '';
      form.enabled = props.robot.enabled;
      form.description = props.robot.description || '';
    } else if (val) {
      isEdit.value = false;
      formRef.value?.resetFields();
      form.enabled = true;
    }
  },
);

async function handleSubmit() {
  if (!formRef.value) return;
  const valid = await formRef.value.validate().catch(() => false);
  if (!valid) return;

  submitting.value = true;
  try {
    emit('submit', { ...form }, props.robot?._id);
    emit('update:visible', false);
  } finally {
    submitting.value = false;
  }
}
</script>
