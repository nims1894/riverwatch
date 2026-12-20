package com.riverwatch.widget

import android.app.Activity
import android.os.Bundle
import android.graphics.Color
import android.graphics.Typeface
import android.text.InputType
import android.view.Gravity
import android.view.WindowManager
import android.widget.*
import android.view.View

class WidgetLoginActivity : Activity() {
    private val bg = Color.rgb(8,23,37)
    private val text = Color.rgb(234,248,255)
    private val cyan = Color.rgb(108,222,233)
    private val muted = Color.rgb(170,198,212)
    private lateinit var email: EditText
    private lateinit var password: EditText
    private lateinit var status: TextView
    private lateinit var action: Button
    private lateinit var logout: Button

    private fun dp(value: Int) = (value*resources.displayMetrics.density).toInt()
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        window.statusBarColor = bg
        window.navigationBarColor = bg
        val scroll = ScrollView(this).apply { setBackgroundColor(bg); setFillViewport(true) }
        val col = LinearLayout(this).apply {
            orientation=LinearLayout.VERTICAL
            gravity=Gravity.CENTER_VERTICAL
            setPadding(dp(26),dp(46),dp(26),dp(46))
        }
        scroll.addView(col)
        setContentView(scroll)
        fun label(value: String, size: Float, color: Int, bold: Boolean = false): TextView =
            TextView(this).apply { this.text=value; textSize=size; setTextColor(color); if(bold)setTypeface(null,Typeface.BOLD); setPadding(0,dp(8),0,dp(8)) }
        col.addView(label("RiverWatch",30f,text,true))
        col.addView(label("RV KORU · SECURE WIDGET",13f,cyan,true))
        col.addView(label("Email",14f,muted))
        email=EditText(this).apply { inputType=InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS; setSingleLine(); setTextColor(this@WidgetLoginActivity.text); setHintTextColor(muted); hint="Email"; isSaveEnabled=false }
        col.addView(email)
        col.addView(label("Password",14f,muted))
        password=EditText(this).apply { inputType=InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD; setSingleLine(); setTextColor(this@WidgetLoginActivity.text); isSaveEnabled=false }
        col.addView(password)
        action=Button(this).apply { text="SIGN IN"; setTextColor(bg); setBackgroundColor(cyan); minHeight=dp(48) }
        col.addView(action)
        logout=Button(this).apply { text="LOG OUT"; setTextColor(this@WidgetLoginActivity.text); setBackgroundColor(Color.rgb(24,54,72)); minHeight=dp(48) }
        col.addView(logout)
        status=label("",15f,muted)
        col.addView(status)
        action.setOnClickListener {
            val user=email.text.toString().trim()
            val pass=password.text.toString()
            password.text.clear()
            if(user.isEmpty()||pass.isEmpty()){status.text="이메일과 비밀번호를 입력하세요.";return@setOnClickListener}
            action.isEnabled=false; logout.isEnabled=false
            status.text="인증 및 위젯 데이터 확인 중…"
            RiverWatchWidgetProvider.loginAccount(applicationContext,user,pass){ok ->
                runOnUiThread {
                    if(isFinishing||isDestroyed)return@runOnUiThread
                    action.isEnabled=true;logout.isEnabled=true
                    if(ok){ updateState(); status.text="연결 완료 · 홈 화면에 Secure 위젯을 추가하세요." }
                    else status.text="로그인 또는 데이터 연결 실패 · 등록 계정과 네트워크를 확인하세요."
                }
            }
        }
        logout.setOnClickListener {
            action.isEnabled=false;logout.isEnabled=false
            RiverWatchWidgetProvider.logoutAccount(applicationContext){
                runOnUiThread {
                    if(isFinishing||isDestroyed)return@runOnUiThread
                    action.isEnabled=true;logout.isEnabled=true;updateState()
                }
            }
        }
        updateState()
    }
    private fun updateState(){
        val signed=WidgetAuth.hasSession(this)
        email.isEnabled=!signed;password.isEnabled=!signed
        action.visibility=if(signed) View.GONE else View.VISIBLE
        logout.visibility=if(signed) View.VISIBLE else View.GONE
        status.text=if(signed) "연결됨 · 홈 화면의 RiverWatch Secure 위젯을 사용할 수 있습니다." else "최초 1회 로그인 후 자동 갱신됩니다."
    }
}
