
pipeline {
    agent any

    tools {
        nodejs 'Node.js 22.x'
    }

    environment {
        API_DIR = 'services/api'
        WEB_DIR = 'services/web'
    }

    stages {
        stage('Checkout') {
            steps {
                echo 'Checking out Doctor Appointment project'
                checkout scm
            }
        }

        stage('Check Versions') {
            steps {
                sh '''
                    node -v
                    npm -v
                '''
            }
        }

        stage('Install Backend Dependencies') {
            steps {
                dir('services/api') {
                    sh 'npm install'
                }
            }
        }

        stage('Backend Tests') {
            steps {
                sh 'npm --prefix services/api test --if-present'
            }
        }

        stage('Install Frontend Dependencies') {
            steps {
                dir('services/web') {
                    sh 'npm install'
                }
            }
        }

        stage('Build Frontend') {
            steps {
                sh 'npm --prefix services/web run build'
            }
        }
    }

    post {
        success {
            echo 'Doctor Appointment build completed successfully!'
        }

        failure {
            echo 'Build failed. Check the Jenkins console output.'
        }
    }
}
