<template>
  <view class="page">
    <BlHeader :title="$t('隐私政策')" back />

    <view class="card">
      <view class="row" @click="showPrivacy = true">
        <text class="label">{{ $t('隐私政策') }}</text>
        <image class="chev-img" src="/static/my/icon_chevron_right.png" mode="aspectFit" />
      </view>
    </view>
    <PrivacyPolicyPopup v-model="showPrivacy" />
  </view>
</template>

<script setup>
import { ref } from 'vue'
import BlHeader from '../../components/BlHeader.vue'
import PrivacyPolicyPopup from '../../components/PrivacyPolicyPopup.vue'

const showPrivacy = ref(false)
</script>

<style scoped lang="scss">
.page {
  min-height: 100vh;
  background: #ffffff;
}

.card {
  margin: 28rpx 28rpx 0;
  background: rgba(17, 17, 17, 0.03);
  border-radius: 28rpx;
  overflow: hidden;
}

.row {
  height: 96rpx;
  padding: 0 22rpx;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.row + .row {
  border-top: 2rpx solid rgba(17, 17, 17, 0.06);
}

.label {
  font-size: 30rpx;
  font-weight: 900;
  color: rgba(17, 17, 17, 0.9);
}

.chev-img {
  width: 22rpx;
  height: 22rpx;
  opacity: 0.55;
}
</style>
