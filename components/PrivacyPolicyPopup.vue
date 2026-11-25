<template>
  <view v-if="modelValue" class="policy-mask" @click.self="close">
    <view class="policy-dialog">
      <view class="policy-header">
        <!-- <text class="policy-title">隐私政策</text> -->
        <text class="policy-close" @click="close">×</text>
      </view>
      <scroll-view class="policy-scroll" scroll-y>
        <rich-text class="policy-content" :nodes="policyContent" />
      </scroll-view>
      <view class="policy-footer">
        <view class="policy-confirm" @click="close">知道了</view>
      </view>
    </view>
  </view>
</template>

<script setup>
import { computed } from 'vue'
import policyHtml from '../static/privacy.html?raw'

const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
})
const emit = defineEmits(['update:modelValue'])

const policyContent = computed(() => {
  const match = String(policyHtml || '').match(/<body[^>]*>([\s\S]*?)<\/body>/i)
  if (!match) return ''
  return match[1]
    .replace(/class="update"/g, 'style="text-align:center;color:#8a8a8a;font-size:13px;margin-bottom:24px;line-height:1.8;"')
    .replace(/class="box"/g, 'style="background-color:#f6f9f7;border:1px solid #e4efe8;border-radius:10px;padding:14px 16px;margin:16px 0;font-size:14px;line-height:1.8;"')
    .replace(/class="contact"/g, 'style="color:#2d7cc9;"')
    .replace(/class="footer"/g, 'style="font-size:12px;color:#9a9a9a;text-align:center;"')
    .replace(/<h1>/g, '<h1 style="font-size:22px;text-align:center;color:#111111;margin:0 0 12px;">')
    .replace(/<h2>/g, '<h2 style="font-size:17px;color:#111111;margin:24px 0 10px;padding-left:10px;border-left:4px solid #4cc38a;">')
    .replace(/<p>/g, '<p style="margin:10px 0;line-height:1.8;color:#1f1f1f;">')
    .replace(/<ul>/g, '<ul style="margin:8px 0 8px 22px;padding:0;">')
    .replace(/<li>/g, '<li style="margin:6px 0;line-height:1.8;color:#1f1f1f;">')
    .replace(/<strong>/g, '<strong style="color:#111111;">')
    .replace(/<hr>/g, '<hr style="border:0;border-top:1px solid #eeeeee;margin:28px 0 16px;">')
})

function close() {
  emit('update:modelValue', false)
}
</script>

<style scoped lang="scss">
.policy-mask {
  position: fixed;
  inset: 0;
  z-index: 10000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 32rpx;
  background: rgba(0, 0, 0, 0.48);
}

.policy-dialog {
  width: 100%;
  max-width: 680rpx;
  height: 82vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border-radius: 24rpx;
  background: #ffffff;
}

.policy-header {
  height: 100rpx;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
  border-bottom: 1rpx solid #eeeeee;
}

.policy-title {
  font-size: 32rpx;
  font-weight: 700;
  color: #171717;
}

.policy-close {
  position: absolute;
  right: 28rpx;
  top: 50%;
  transform: translateY(-50%);
  font-size: 48rpx;
  line-height: 1;
  color: #777777;
}

.policy-scroll {
  flex: 1;
  min-height: 0;
  padding: 24rpx 28rpx;
  box-sizing: border-box;
}

.policy-content {
  font-size: 28rpx;
  line-height: 1.8;
  color: #1f1f1f;
}

.policy-footer {
  flex-shrink: 0;
  padding: 18rpx 28rpx calc(18rpx + env(safe-area-inset-bottom));
  border-top: 1rpx solid #eeeeee;
}

.policy-confirm {
  height: 82rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 16rpx;
  background: #3d6afb;
  color: #ffffff;
  font-size: 30rpx;
  font-weight: 600;
}
</style>
